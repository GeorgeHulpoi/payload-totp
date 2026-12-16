import { type APIRequestContext, expect } from '@playwright/test'
import { Secret } from 'otpauth'

import { test, useApp } from './fixtures'
import { generateCode } from './helpers/totp'

/**
 * `forceSetup` used to be enforced by the admin UI alone: through the API, an account that
 * had not set TOTP up kept every permission of its role with a password alone.
 */
test.describe('forceSetup over the API', () => {
	// The tests only read, except the last.
	const app = useApp({ forceSetup: true }, { mode: 'default' })
	const pending = { email: 'pending@domain.com', password: 'pending_pass' }

	/** Logged in as `pending`, who has a password but no TOTP yet. */
	let api: APIRequestContext
	let adminId: string
	let pendingId: string

	test.beforeAll(async ({ playwright }) => {
		await app.signUp()
		await app.setupTotp()
		adminId = (await (await app.request.get('/api/users/me')).json()).user.id

		const created = await app.request.post('/api/users', { data: pending })
		expect(created.status()).toBe(201)
		pendingId = (await created.json()).doc.id

		const loginContext = await playwright.request.newContext({ baseURL: app.baseURL })
		const login = await loginContext.post('/api/users/login', { data: pending })
		const { token } = await login.json()

		// The session cookie from the login, plus its token in a header.
		api = await playwright.request.newContext({
			baseURL: app.baseURL,
			extraHTTPHeaders: { Authorization: `JWT ${token}` },
			storageState: await loginContext.storageState(),
		})
		await loginContext.dispose()
	})

	test.afterAll(async () => {
		await api?.dispose()
	})

	test('cannot create an account', async () => {
		const res = await api.post('/api/users', {
			data: { email: 'created@domain.com', password: 'created_pass' },
		})
		expect(res.status()).toBe(403)
	})

	test('cannot read other collections', async () => {
		expect((await api.get('/api/authors')).status()).toBe(403)
	})

	test('cannot update their own account', async () => {
		const res = await api.patch(`/api/users/${pendingId}`, {
			data: { email: 'renamed@domain.com' },
		})
		expect(res.status()).toBe(403)
	})

	test('sees only their own account', async () => {
		const list = await (await api.get('/api/users')).json()
		expect(list.totalDocs).toBe(1)
		expect(list.docs[0].email).toBe(pending.email)
		expect((await api.get(`/api/users/${adminId}`)).status()).toBe(404)
	})

	test('can still load /me', async () => {
		const res = await api.get('/api/users/me')
		expect(res.status()).toBe(200)
		expect((await res.json()).user.email).toBe(pending.email)
	})

	test('is refused over GraphQL', async () => {
		const res = await api.post('/api/graphql', {
			data: {
				query: 'mutation { createUser(data: { email: "gql@domain.com", password: "gql_pass" }) { id } }',
			},
		})
		const body = await res.json()
		expect(body.errors?.length).toBeGreaterThan(0)
		expect(body.data?.createUser ?? null).toBeNull()
	})

	test('cannot lock documents', async () => {
		const res = await api.post('/api/payload-locked-documents', {
			data: { globalSlug: 'settings', user: { relationTo: 'users', value: pendingId } },
		})
		expect(res.status()).toBe(403)
	})

	test('gets access once TOTP is set up', async () => {
		const secret = new Secret({ size: 32 }).base32
		const res = await api.post('/api/setup-totp', {
			data: { secret, token: generateCode(secret) },
		})
		expect(await res.json()).toEqual({ ok: true })

		expect((await api.get('/api/authors')).status()).toBe(200)
	})
})
