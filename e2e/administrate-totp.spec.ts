import { randomUUID } from 'crypto'

import { type APIRequestContext, expect, type Route } from '@playwright/test'
import { Secret } from 'otpauth'

import type { App } from './app'

import { test, useApp } from './fixtures'
import { ADMIN, DASHBOARD_URL, MAX_LOGIN_ATTEMPTS, MESSAGES, SETUP_URL } from './helpers/constants'
import { okBody } from './helpers/okBody'
import { generateCode, wrongCode } from './helpers/totp'

const NOT_ALLOWED = { message: MESSAGES.notAllowed, ok: false }

const userNamed = (name: string) => ({ email: `${name}@domain.com`, password: `${name}_pass` })

/** Logs in with the password, on a session of its own. */
async function logIn(app: App, user: typeof ADMIN) {
	const api = await app.newSession()
	expect((await api.post('/api/users/login', { data: user })).ok()).toBeTruthy()

	return api
}

/** Sets TOTP up for a logged-in session, which leaves it verified. */
async function enroll(api: APIRequestContext) {
	const secret = new Secret({ size: 32 }).base32
	const res = await api.post('/api/setup-totp', { data: { secret, token: generateCode(secret) } })
	expect(await okBody(res)).toEqual({ ok: true })

	return secret
}

/** Creates a user, as the one logged in on the page, and returns the ID. */
async function createUser(app: App, user: typeof ADMIN): Promise<string> {
	const res = await app.request.post('/api/users', { data: user })
	expect(res.status()).toBe(201)

	return (await res.json()).doc.id
}

async function createEnrolledUser(app: App, user: typeof ADMIN) {
	const id = await createUser(app, user)
	const api = await logIn(app, user)

	return { id, api, totpSecret: await enroll(api) }
}

const me = async (api: APIRequestContext) => okBody(await api.get('/api/users/me'))

const removeFrom = async (api: APIRequestContext, id: string) =>
	okBody(await api.post(`/api/remove-totp/${id}`))

/** Whether a user has TOTP, as the administrator on the page reads it. */
const hasTotp = async (app: App, id: string) =>
	(await okBody(await app.request.get(`/api/users/${id}`))).hasTotp

test.describe('administrate totp', () => {
	test.describe('API', () => {
		const app = useApp({ administrator: ADMIN.email }, { mode: 'default' })
		const COLLEAGUE = userNamed('colleague')

		let adminID: string
		/** Has TOTP, which every test that uses them leaves in place. */
		let colleague: Awaited<ReturnType<typeof createEnrolledUser>>

		test.beforeAll(async () => {
			await app.signUp()
			await enroll(app.request)
			adminID = (await me(app.request)).user.id
			colleague = await createEnrolledUser(app, COLLEAGUE)
		})

		const readers = {
			GraphQL: async (api: APIRequestContext) => {
				const res = await api.post('/api/graphql', {
					data: { query: 'query { Users { docs { email, hasTotp } } }' },
				})

				return (await okBody(res)).data.Users.docs
			},
			REST: async (api: APIRequestContext) =>
				(await okBody(await api.get('/api/users'))).docs,
		}

		for (const [name, read] of Object.entries(readers)) {
			test(`should show only the administrator who else has TOTP, over ${name}`, async () => {
				const seenBy = async (api: APIRequestContext, { email }: typeof ADMIN) => {
					const docs: { email: string; hasTotp?: boolean | null }[] = await read(api)
					const doc = docs.find((candidate) => candidate.email === email)
					expect(doc).toBeDefined()

					return doc!.hasTotp ?? undefined
				}

				expect(await seenBy(app.request, COLLEAGUE)).toBe(true)
				expect(await seenBy(colleague.api, ADMIN)).toBeUndefined()
				expect(await seenBy(colleague.api, COLLEAGUE)).toBe(true)
			})
		}

		test('should refuse an anonymous request', async () => {
			expect(await removeFrom(await app.newSession(), colleague.id)).toEqual({
				message: MESSAGES.unauthorized,
				ok: false,
			})
			expect(await hasTotp(app, colleague.id)).toBe(true)
		})

		test('should refuse a user who is not an administrator', async () => {
			expect(await removeFrom(colleague.api, adminID)).toEqual(NOT_ALLOWED)
			expect(await hasTotp(app, adminID)).toBe(true)
		})

		test('should refuse an administrator who still has to enter a code', async () => {
			const unverified = await logIn(app, ADMIN)

			expect(await removeFrom(unverified, colleague.id)).toEqual(NOT_ALLOWED)
			expect(await hasTotp(app, colleague.id)).toBe(true)
		})

		test('should refuse administrators their own TOTP', async () => {
			expect(await removeFrom(app.request, adminID)).toEqual(NOT_ALLOWED)
			// MongoDB finds the same user by it.
			expect(await removeFrom(app.request, adminID.toUpperCase())).toEqual(NOT_ALLOWED)
			expect(await hasTotp(app, adminID)).toBe(true)
		})

		test('should give the same answer for a user who does not exist', async () => {
			expect(await removeFrom(app.request, '0'.repeat(24))).toEqual(NOT_ALLOWED)
			expect(await removeFrom(app.request, 'not-an-id')).toEqual(NOT_ALLOWED)
		})

		test('should let the user log in without a code after the removal', async () => {
			const user = userNamed('lost-phone')
			const { id } = await createEnrolledUser(app, user)

			const before = await logIn(app, user)
			expect((await before.get('/api/authors')).status()).toBe(403)

			expect(await removeFrom(app.request, id)).toEqual({ ok: true })
			expect(await hasTotp(app, id)).toBe(false)

			const after = await logIn(app, user)
			expect((await after.get('/api/authors')).status()).toBe(200)

			// The administrator's own session is still the verified one.
			expect((await me(app.request)).strategy).toBe('totp')
		})

		test('should ask sessions verified before the removal for a code of the new TOTP', async () => {
			const user = userNamed('lost-laptop')
			const { id, api: laptop } = await createEnrolledUser(app, user)
			expect((await me(laptop)).strategy).toBe('totp')

			expect(await removeFrom(app.request, id)).toEqual({ ok: true })
			expect((await me(laptop)).strategy).toBe('local-jwt')

			const totpSecret = await enroll(await logIn(app, user))
			expect((await laptop.get('/api/authors')).status()).toBe(403)

			// Neither does a refresh bring it back.
			expect((await laptop.post('/api/users/refresh-token')).ok()).toBeTruthy()
			expect((await laptop.get('/api/authors')).status()).toBe(403)

			const token = generateCode(totpSecret)
			expect(await okBody(await laptop.post('/api/verify-totp', { data: { token } }))).toEqual({
				ok: true,
			})
			expect((await laptop.get('/api/authors')).status()).toBe(200)
		})

		test('should accept the API key of an administrator', async () => {
			const { id } = await createEnrolledUser(app, userNamed('api-key'))
			const apiKey = randomUUID()
			const saved = await app.request.patch(`/api/users/${adminID}`, {
				data: { apiKey, enableAPIKey: true },
			})
			expect(saved.ok()).toBeTruthy()

			const guest = await app.newSession()
			const res = await guest.post(`/api/remove-totp/${id}`, {
				headers: { Authorization: `users API-Key ${apiKey}` },
			})

			expect(await okBody(res)).toEqual({ ok: true })
			expect(await hasTotp(app, id)).toBe(false)
		})

		test('should lift the lock on codes, but not the one on the password', async () => {
			const user = userNamed('locked')
			const { id, api, totpSecret } = await createEnrolledUser(app, user)
			const verify = async (token: string) =>
				okBody(await api.post('/api/verify-totp', { data: { token } }))
			const passwordLogin = async () =>
				(await (await app.newSession()).post('/api/users/login', { data: user })).status()

			for (let attempt = 1; attempt <= MAX_LOGIN_ATTEMPTS; attempt++) {
				await verify(wrongCode(totpSecret))
			}

			expect(await verify(generateCode(totpSecret))).toEqual({
				message: MESSAGES.locked,
				ok: false,
			})

			expect(await removeFrom(app.request, id)).toEqual({ ok: true })

			// The session they still have can set TOTP up again, and its codes are accepted.
			expect(await verify(generateCode(await enroll(api)))).toEqual({ ok: true })
			expect(await passwordLogin()).toBe(401)

			const unlock = await app.request.post('/api/users/unlock', {
				data: { email: user.email },
			})
			expect(unlock.ok()).toBeTruthy()
			expect(await passwordLogin()).toBe(200)
		})
	})

	test.describe('Dashboard', () => {
		const COLLEAGUE = userNamed('colleague')

		const badge = (app: App) => app.totpField.getByText('Configured')

		async function openDialog(app: App, id: string) {
			await app.openUser(id)
			await app.removeButton.click()
			await expect(app.removeFromUserDialog).toBeVisible()
		}

		const confirm = (app: App) => app.removeFromUserDialog.locator('#confirm-action').click()

		/** Confirms, and waits for the page to come back from the reload that follows. */
		async function confirmRemoval(app: App) {
			await Promise.all([app.page.waitForEvent('load'), confirm(app)])
			await app.waitForForm()
		}

		test.describe('forceSetup is false', () => {
			const app = useApp({ administrator: ADMIN.email })

			let adminID: string
			let colleagueID: string

			test.beforeAll(async () => {
				await app.signUp()
				await enroll(app.request)
				adminID = (await me(app.request)).user.id
				colleagueID = (await createEnrolledUser(app, COLLEAGUE)).id
			})

			test('should have nothing to remove from a user without TOTP', async () => {
				await app.openUser(await createUser(app, userNamed('newcomer')))

				await expect(app.totpField).toBeVisible()
				await expect(badge(app)).not.toBeVisible()
				await expect(app.removeButton).not.toBeVisible()
				await expect(app.setupLink).not.toBeVisible()
			})

			test('should show that a user has TOTP, with a button to remove it', async () => {
				await app.openUser(colleagueID)

				await expect(badge(app)).toBeVisible()
				await expect(app.removeButton).toBeVisible()
			})

			test('should name the user in the dialog, and keep their TOTP on cancel', async () => {
				await openDialog(app, colleagueID)

				await expect(app.removeFromUserDialog).toContainText(
					`${COLLEAGUE.email} will no longer be asked for a code`,
				)

				await app.removeFromUserDialog.locator('#confirm-cancel').click()

				await expect(app.removeFromUserDialog).not.toBeVisible()
				expect(await hasTotp(app, colleagueID)).toBe(true)
			})

			test('should say why a removal is refused', async () => {
				const { id } = await createEnrolledUser(app, userNamed('leaver'))
				await openDialog(app, id)

				// Someone else deletes the user while the dialog is open.
				expect((await app.request.delete(`/api/users/${id}`)).ok()).toBeTruthy()
				await confirm(app)

				await expect(app.page.getByText(MESSAGES.notAllowed)).toBeVisible()
			})

			const failures: Record<string, (route: Route) => Promise<void>> = {
				'the request does not go through': (route) => route.abort(),
				// The shape of Payload's own errors, which have no `message`.
				'the server fails': (route) =>
					route.fulfill({ json: { errors: [{ message: 'Oops' }] }, status: 500 }),
			}

			for (const [name, fail] of Object.entries(failures)) {
				test(`should show an error when ${name}`, async () => {
					await app.page.route('**/api/remove-totp/*', fail)
					await openDialog(app, colleagueID)
					await confirm(app)

					await expect(app.page.getByText(MESSAGES.error)).toBeVisible()
					await expect(app.removeFromUserDialog).not.toBeVisible()
					await expect(badge(app)).toBeVisible()

					await app.page.unroute('**/api/remove-totp/*')
				})
			}

			test('should still ask administrators for a code on their own account', async () => {
				await app.page.goto('/admin/account')
				await app.waitForForm()
				await app.removeButton.click()

				await expect(app.removeDialog).toBeVisible()
				await expect(app.removeCodeInput).toBeVisible()
				await expect(app.removeFromUserDialog).not.toBeVisible()
			})

			test('should remove TOTP once confirmed', async () => {
				await openDialog(app, colleagueID)
				await confirmRemoval(app)

				await expect(app.totpField).toBeVisible()
				await expect(badge(app)).not.toBeVisible()
				await expect(app.removeButton).not.toBeVisible()
				expect(await hasTotp(app, colleagueID)).toBe(false)
			})

			test('should then let the user in with their password alone', async () => {
				await app.logout()
				await app.login({ expectedURL: DASHBOARD_URL, user: COLLEAGUE })

				await expect(app.page).toHaveTitle('Dashboard - Payload')
			})

			// Continues as the colleague, who is not an administrator.
			test('should not show others the field on the administrator', async () => {
				await app.openUser(adminID)

				await expect(app.page.locator('#field-email')).toHaveValue(ADMIN.email)
				await expect(app.totpField).not.toBeVisible()
			})
		})

		test.describe('forceSetup is true', () => {
			const app = useApp({ administrator: ADMIN.email, forceSetup: true })

			let colleague: Awaited<ReturnType<typeof createEnrolledUser>>

			test.beforeAll(async () => {
				await app.signUp()
				await app.setupTotp()
				colleague = await createEnrolledUser(app, COLLEAGUE)
			})

			test('should remove TOTP once confirmed', async () => {
				expect((await colleague.api.get('/api/authors')).status()).toBe(200)

				await openDialog(app, colleague.id)
				await confirmRemoval(app)

				await expect(badge(app)).not.toBeVisible()
				expect(await hasTotp(app, colleague.id)).toBe(false)
			})

			test('should then hold back the session that was verified', async () => {
				expect((await colleague.api.get('/api/authors')).status()).toBe(403)
			})

			test('should then have the user set TOTP up again', async () => {
				await app.logout()
				await app.login({ expectedURL: SETUP_URL, user: COLLEAGUE })
				await app.setupTotp()

				expect((await me(app.request)).strategy).toBe('totp')
			})
		})
	})
})
