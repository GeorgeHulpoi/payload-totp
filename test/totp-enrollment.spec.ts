/**
 * The TOTP cookie belongs to the secret it was issued for. Tied to the user alone, it outlived
 * a removal: a lost device that was still logged in stayed verified, also after the user had
 * set TOTP up again, for as long as it kept refreshing.
 */

import type { AuthStrategy, PayloadRequest } from 'payload'

import jwt from 'jsonwebtoken'
import { Secret, TOTP } from 'otpauth'

const jar = new Map<string, string>()
const cookieStore = {
	get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
	set: jest.fn((name: string, value: string) => void jar.set(name, value)),
}

jest.mock('next/headers.js', () => ({ cookies: async () => cookieStore }))

import { setSecret } from '../src/api/setSecret'
import { verifyToken } from '../src/api/verifyToken'
import { refreshTotpCookieAfterRefresh } from '../src/hooks/refreshTotpCookieAfterRefresh'
import { strategy } from '../src/strategy'
import { getEnrollment } from '../src/utilities/enrollment'

const SIGNING_SECRET = 'test-secret'
const COOKIE = 'payload-totp'
const USER = { id: 1, _strategy: 'local-jwt', collection: 'users' }

const pluginOptions = { collection: 'users' as const }
const collection = {
	slug: 'users',
	auth: { cookies: {}, maxLoginAttempts: 0, tokenExpiration: 7200 },
}

/** The secret in the database. */
let totpSecret: null | string
/** Who the password session is for. */
let sessionUser: typeof USER

const localJwt = {
	name: 'local-jwt',
	authenticate: async () => ({ user: sessionUser }),
} as unknown as AuthStrategy

const payload = {
	authStrategies: [localJwt],
	collections: { users: { config: collection } },
	config: { cookiePrefix: 'payload' },
	db: {
		findOne: async ({ collection }: { collection: string }) =>
			collection === 'users' ? { totpSecret } : {},
	},
	logger: { warn: jest.fn() },
	secret: SIGNING_SECRET,
	update: async ({ data }: { data: { totpSecret: string } }) => {
		totpSecret = data.totpSecret
	},
}

const newSecret = () => new Secret({ size: 20 }).base32
const codeFor = (secret: string) => new TOTP({ secret: Secret.fromBase32(secret) }).generate()

const request = (body: object, hasTotp: boolean) =>
	({
		i18n: { t: (key: string) => key },
		json: async () => body,
		payload,
		t: (key: string) => key,
		user: { ...USER, hasTotp },
	}) as unknown as PayloadRequest

/** Sets TOTP up in this session, which leaves its cookie in the jar. */
async function enroll() {
	const secret = newSecret()
	const res = await setSecret(pluginOptions)(request({ secret, token: codeFor(secret) }, false))
	expect(await res.json()).toEqual({ ok: true })
}

const authenticate = async () =>
	(await strategy.authenticate({ headers: new Headers(), payload } as never)).user

const refresh = () =>
	refreshTotpCookieAfterRefresh({ collection, req: { payload, user: sessionUser } } as never)

const VERIFIED = expect.objectContaining({ id: USER.id, _strategy: 'totp' })

const changes: [string, () => void][] = [
	['removed', () => (totpSecret = null)],
	['set up again', () => (totpSecret = newSecret())],
]

beforeEach(() => {
	jar.clear()
	cookieStore.set.mockClear()
	totpSecret = null
	sessionUser = USER
})

describe('the TOTP strategy', () => {
	test('accepts the cookie written by the setup', async () => {
		await enroll()

		expect(await authenticate()).toEqual(VERIFIED)
	})

	test('accepts the cookie written for a correct code', async () => {
		totpSecret = newSecret()
		await verifyToken(pluginOptions)(request({ token: codeFor(totpSecret) }, true))

		expect(await authenticate()).toEqual(VERIFIED)
	})

	test.each(changes)('rejects the cookie once TOTP is %s', async (_, change) => {
		await enroll()
		change()

		expect(await authenticate()).toBeNull()
	})

	test('rejects a cookie that does not say which secret it is for', async () => {
		await enroll()
		jar.set(COOKIE, jwt.sign({ originalStrategy: 'local-jwt', userId: 1 }, SIGNING_SECRET))

		expect(await authenticate()).toBeNull()
	})

	test('rejects the cookie for a user of another collection with the same ID', async () => {
		await enroll()
		sessionUser = { ...USER, collection: 'customers' }

		expect(await authenticate()).toBeNull()
	})
})

describe('the refresh hook', () => {
	test('renews the cookie', async () => {
		await enroll()
		cookieStore.set.mockClear()
		await refresh()

		expect(cookieStore.set).toHaveBeenCalledTimes(1)
		expect(await authenticate()).toEqual(VERIFIED)
	})

	test.each(changes)('does not renew the cookie once TOTP is %s', async (_, change) => {
		await enroll()
		cookieStore.set.mockClear()
		change()
		await refresh()

		expect(cookieStore.set).not.toHaveBeenCalled()
	})
})

describe('getEnrollment', () => {
	// The browser can read what is in the cookie.
	test('does not contain the secret', () => {
		expect(getEnrollment('JBSWY3DPEHPK3PXP', SIGNING_SECRET)).not.toContain('JBSWY3DPEHPK3PXP')
	})

	// Both are an HMAC with Payload's secret, and the user chooses the TOTP secret: without a
	// difference, the cookie would hand out the signature of a token they made up.
	test('is not the signature of a token', () => {
		const [header, body, signature] = jwt.sign({ id: 1 }, SIGNING_SECRET).split('.')

		expect(getEnrollment(`${header}.${body}`, SIGNING_SECRET)).not.toBe(signature)
	})
})
