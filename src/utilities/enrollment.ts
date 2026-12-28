import type { Payload, PayloadRequest } from 'payload'

import { createHmac } from 'crypto'

import type { AuthenticatedUser } from '../types.js'

import { getTotpSecret } from './getTotpSecret.js'

/**
 * Names the TOTP secret a cookie was issued for, without revealing it: the browser can read
 * what is in the cookie.
 *
 * The prefix keeps it from being the signature of a token. Those are an HMAC with the same key,
 * and it is the user who chooses the TOTP secret.
 */
export const getEnrollment = (totpSecret: string, secret: string) =>
	createHmac('sha256', secret).update(`totp-enrollment:${totpSecret}`).digest('base64url')

type Args = {
	enrollment: string | undefined
	payload: Payload
	/** The request to read within, forwarded to `getTotpSecret`. See GHSA-9qjh-q92h-hw4c. */
	req?: PayloadRequest
	user: AuthenticatedUser
}

/**
 * Whether `enrollment` names the secret the user has now. Once their TOTP is removed or set up
 * again it doesn't, which is what ends the sessions verified before that.
 */
export async function isCurrentEnrollment({
	enrollment,
	payload,
	req,
	user,
}: Args): Promise<boolean> {
	// The user's own collection: one of another collection may have the same ID.
	if (!enrollment || !user.collection) {
		return false
	}

	const totpSecret = await getTotpSecret({ collection: user.collection, payload, req, user })

	return Boolean(totpSecret) && enrollment === getEnrollment(totpSecret!, payload.secret)
}
