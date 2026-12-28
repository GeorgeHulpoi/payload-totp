import type { Payload, PayloadRequest } from 'payload'

import jwt from 'jsonwebtoken'
import { cookies } from 'next/headers.js'

import type { AuthenticatedUser, TotpTokenPayload } from '../types.js'

import { TOTP_STRATEGY_NAME } from '../constants.js'
import { isCurrentEnrollment } from './enrollment.js'

type Args = {
	payload: Payload
	/**
	 * The request to read the secret within, forwarded to the enrollment check. Pass it from a
	 * hook inside an operation's transaction, so that read joins it instead of taking a second
	 * pool connection. See GHSA-9qjh-q92h-hw4c.
	 */
	req?: PayloadRequest
	user: AuthenticatedUser
}

/**
 * Reads the TOTP cookie of the current request, returning its payload only when it
 * can be trusted: signed with the current secret, issued for this user, the session they are
 * in and the TOTP they have now, and naming a strategy other than the TOTP strategy itself.
 * Anything else yields `undefined`.
 */
export async function readTotpCookie({
	payload,
	req,
	user,
}: Args): Promise<TotpTokenPayload | undefined> {
	if (!user) {
		return undefined
	}

	const cookieStore = await cookies()
	const totpCookie = cookieStore.get(`${payload.config.cookiePrefix}-totp`)

	if (!totpCookie?.value) {
		return undefined
	}

	let decoded: Partial<TotpTokenPayload>

	try {
		decoded = jwt.verify(totpCookie.value, payload.secret) as Partial<TotpTokenPayload>
	} catch {
		return undefined
	}

	const { enrollment, originalStrategy, sid, userId } = decoded

	if (typeof userId !== 'number' && typeof userId !== 'string') {
		return undefined
	}

	if (String(userId) !== String(user.id)) {
		return undefined
	}

	// The strategy already refused the cookie of another session. The refresh hook would turn it
	// into one for this session.
	if (sid !== user._sid) {
		return undefined
	}

	// A cookie naming the TOTP strategy is self-referential: delegating to it would
	// make the strategy call itself without a termination condition.
	if (!originalStrategy || originalStrategy === TOTP_STRATEGY_NAME) {
		return undefined
	}

	if (!enrollment || !(await isCurrentEnrollment({ enrollment, payload, req, user }))) {
		return undefined
	}

	return { enrollment, originalStrategy, sid, userId }
}
