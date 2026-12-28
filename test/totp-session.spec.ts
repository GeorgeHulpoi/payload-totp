/**
 * The TOTP cookie belongs to the session the code was entered in. Tied to the user alone, a copy
 * of it outlived the logout, and verified any later session that was opened with the password.
 */

import type { AuthStrategy } from 'payload'

import jwt from 'jsonwebtoken'

const jar = new Map<string, string>()
const cookieStore = {
	get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
	set: jest.fn((name: string, value: string) => void jar.set(name, value)),
}

jest.mock('next/headers.js', () => ({ cookies: async () => cookieStore }))

import { refreshTotpCookieAfterRefresh } from '../src/hooks/refreshTotpCookieAfterRefresh'
import { setCookie } from '../src/setCookie'
import { strategy } from '../src/strategy'
import { getEnrollment } from '../src/utilities/enrollment'

const SIGNING_SECRET = 'test-secret'
const TOTP_SECRET = 'JBSWY3DPEHPK3PXP'
const COOKIE = 'payload-totp'

const auth = { cookies: {}, tokenExpiration: 7200 }
const enrollment = getEnrollment(TOTP_SECRET, SIGNING_SECRET)

/** The user as Payload's own strategy returns them; without sessions there is no `_sid`. */
const userIn = (sid?: string) => ({
	id: 1,
	_strategy: 'local-jwt',
	collection: 'users',
	...(sid ? { _sid: sid } : {}),
})

/** The session of the request. */
let user: ReturnType<typeof userIn>

const payload = {
	authStrategies: [
		{ name: 'local-jwt', authenticate: async () => ({ user }) } as unknown as AuthStrategy,
	],
	config: { cookiePrefix: 'payload' },
	db: { findOne: async () => ({ totpSecret: TOTP_SECRET }) },
	logger: { warn: jest.fn() },
	secret: SIGNING_SECRET,
}

/** Enters a code in the session, which leaves its cookie in the jar. */
async function verifyIn(sid?: string) {
	user = userIn(sid)
	await setCookie({
		authConfig: auth,
		cookiePrefix: 'payload',
		enrollment,
		secret: SIGNING_SECRET,
		user,
	})
	expect(jar.has(COOKIE)).toBe(true)
	cookieStore.set.mockClear()
}

/** The cookie that versions before this check wrote. */
const givenCookieWithoutSession = () =>
	jar.set(
		COOKIE,
		jwt.sign({ enrollment, originalStrategy: 'local-jwt', userId: 1 }, SIGNING_SECRET),
	)

const authenticate = async () =>
	(await strategy.authenticate({ headers: new Headers(), payload } as never)).user

const refresh = (strategyName = 'local-jwt') =>
	refreshTotpCookieAfterRefresh({
		collection: { auth },
		req: { payload, user: { ...user, _strategy: strategyName } },
	} as never)

beforeEach(() => {
	jar.clear()
	cookieStore.set.mockClear()
})

describe('the TOTP strategy', () => {
	test('accepts the cookie in the session it was issued in', async () => {
		await verifyIn('session-1')

		expect(await authenticate()).toEqual(
			expect.objectContaining({ id: 1, _sid: 'session-1', _strategy: 'totp' }),
		)
	})

	test('rejects the cookie in another session of the same user', async () => {
		await verifyIn('session-1')
		user = userIn('session-2')

		expect(await authenticate()).toBeNull()
	})

	test('rejects a cookie that does not say which session it is for', async () => {
		givenCookieWithoutSession()
		user = userIn('session-1')

		expect(await authenticate()).toBeNull()
	})

	test('accepts the cookie of a user without sessions', async () => {
		await verifyIn()

		expect(await authenticate()).toEqual(expect.objectContaining({ id: 1, _strategy: 'totp' }))
	})
})

describe('the refresh hook', () => {
	test('renews the cookie for the same session', async () => {
		await verifyIn('session-1')
		await refresh('totp')

		expect(cookieStore.set).toHaveBeenCalledTimes(1)
		expect(await authenticate()).toEqual(expect.objectContaining({ _strategy: 'totp' }))
	})

	test('does not turn the cookie of another session into one for this session', async () => {
		await verifyIn('session-1')
		user = userIn('session-2')
		await refresh()

		expect(cookieStore.set).not.toHaveBeenCalled()
		expect(await authenticate()).toBeNull()
	})

	test('does not renew a cookie that does not say which session it is for', async () => {
		givenCookieWithoutSession()
		user = userIn('session-1')
		await refresh()

		expect(cookieStore.set).not.toHaveBeenCalled()
	})
})
