import { expect } from '@playwright/test'

import { test, useApp } from './fixtures'
import { ADMIN, MESSAGES, VERIFY_URL } from './helpers/constants'
import { okBody } from './helpers/okBody'
import { generateCode, totpFor, typeCode } from './helpers/totp'

/** Payload's default `maxLoginAttempts`, which the dev users collection keeps. */
const MAX_LOGIN_ATTEMPTS = 5

const INCORRECT = { message: MESSAGES.incorrectCode, ok: false }
const LOCKED = { message: MESSAGES.locked, ok: false }

/** A code outside the steps the endpoints accept, now and for the next few minutes. */
function wrongCode(totpSecret: string) {
	const totp = totpFor(totpSecret)
	const accepted = new Set<string>()

	for (let step = -2; step <= 10; step++) {
		accepted.add(totp.generate({ timestamp: Date.now() + step * 30_000 }))
	}

	let code = 0

	while (accepted.has(code.toString().padStart(6, '0'))) {
		code++
	}

	return code.toString().padStart(6, '0')
}

test.describe(
	'code attempt lockout',
	{
		annotation: {
			type: 'issue',
			description: 'https://github.com/GeorgeHulpoi/payload-totp/issues/73',
		},
	},
	() => {
		test.describe('on the verify screen', () => {
			const app = useApp({ forceSetup: true })
			let totpSecret: string

			const verify = async (token: string) =>
				okBody(await app.request.post('/api/verify-totp', { data: { token } }))
			const login = () => app.request.post('/api/users/login', { data: ADMIN })

			test.beforeAll(async () => {
				await app.signUp()
				totpSecret = await app.setupTotp()
				await app.logout()
				await app.login()
			})

			test('should keep the count through a refresh and a new login', async () => {
				for (let attempt = 1; attempt < MAX_LOGIN_ATTEMPTS; attempt++) {
					expect(await verify(wrongCode(totpSecret))).toEqual(INCORRECT)
				}

				// Both write the whole user document back, and the login clears Payload's
				// own count of wrong passwords.
				expect((await app.request.post('/api/users/refresh-token')).ok()).toBeTruthy()
				expect((await login()).ok()).toBeTruthy()

				expect(await verify(wrongCode(totpSecret))).toEqual(INCORRECT)
				expect(await verify(wrongCode(totpSecret))).toEqual(LOCKED)
			})

			test('should refuse a correct code while locked', async () => {
				expect(await verify(generateCode(totpSecret))).toEqual(LOCKED)
			})

			test('should show the lock on the form', async () => {
				await typeCode(app.codeInput, generateCode(totpSecret))

				await expect(app.page.getByText(LOCKED.message)).toBeVisible()
				await expect(app.page).toHaveURL(VERIFY_URL)
			})

			test('should refuse the password too', async () => {
				const res = await login()

				expect(res.status()).toBe(401)
				expect((await res.json()).errors[0].message).toBe(LOCKED.message)
			})
		})

		test.describe('while logins overlap the codes', () => {
			const app = useApp({ forceSetup: true })
			let totpSecret: string

			test.beforeAll(async () => {
				await app.signUp()
				totpSecret = await app.setupTotp()
				await app.logout()
				await app.login()
			})

			// Payload's login, refresh and logout write back the whole user document they
			// read when they started, so a count kept on it is put back by each of them. These
			// are also the user's first codes, sent at once.
			test('should check no more than the allowed codes', async () => {
				const token = wrongCode(totpSecret)
				const post = (path: string, data?: object) =>
					app.request.post(`/api${path}`, { data })

				const replies = await Promise.all(
					Array.from({ length: MAX_LOGIN_ATTEMPTS * 4 }, async () => {
						const [code] = await Promise.all([
							post('/verify-totp', { token }),
							post('/users/login', ADMIN),
							post('/users/refresh-token'),
						])

						return okBody(code)
					}),
				)

				expect(replies.filter((reply) => reply.message === INCORRECT.message)).toHaveLength(
					MAX_LOGIN_ATTEMPTS,
				)
				expect(
					await okBody(await post('/verify-totp', { token: generateCode(totpSecret) })),
				).toEqual(LOCKED)
			})
		})

		// Each test here starts from the count or the lock the one before it left.
		test.describe('with a verified session', () => {
			const app = useApp()
			let totpSecret: string

			const verify = async (token: string) =>
				okBody(await app.request.post('/api/verify-totp', { data: { token } }))
			const remove = async (token: string) =>
				okBody(await app.request.post('/api/remove-totp', { data: { token } }))

			test.beforeAll(async () => {
				await app.signUp()
				totpSecret = await app.setupTotp()
			})

			test('should clear the count after a correct code', async () => {
				for (let attempt = 1; attempt < MAX_LOGIN_ATTEMPTS; attempt++) {
					expect(await verify(wrongCode(totpSecret))).toEqual(INCORRECT)
				}

				expect(await verify(generateCode(totpSecret))).toEqual({ ok: true })

				// Had the count survived, the second of these would be refused as locked.
				expect(await verify(wrongCode(totpSecret))).toEqual(INCORRECT)
				expect(await verify(wrongCode(totpSecret))).toEqual(INCORRECT)

				expect(await verify(generateCode(totpSecret))).toEqual({ ok: true })
			})

			test('should accept a correct code on the last allowed attempt', async () => {
				for (let attempt = 1; attempt < MAX_LOGIN_ATTEMPTS; attempt++) {
					expect(await remove(wrongCode(totpSecret))).toEqual(INCORRECT)
				}

				expect(await verify(generateCode(totpSecret))).toEqual({ ok: true })
			})

			test('should check no more than the allowed codes of a parallel burst', async () => {
				const token = wrongCode(totpSecret)
				const replies = await Promise.all(
					Array.from({ length: MAX_LOGIN_ATTEMPTS * 2 }, () => remove(token)),
				)

				expect(replies.filter((reply) => reply.message === INCORRECT.message)).toHaveLength(
					MAX_LOGIN_ATTEMPTS,
				)
				expect(replies.filter((reply) => reply.message === LOCKED.message)).toHaveLength(
					MAX_LOGIN_ATTEMPTS,
				)
			})

			test('should keep TOTP when a correct code arrives while locked', async () => {
				expect(await remove(generateCode(totpSecret))).toEqual(LOCKED)

				const me = await okBody(await app.request.get('/api/users/me'))
				expect(me?.user?.hasTotp).toBeTruthy()
			})

			test('should stay locked when the user unlocks their own account', async () => {
				// Payload lets any logged-in user unlock by default.
				const unlock = await app.request.post('/api/users/unlock', {
					data: { email: ADMIN.email },
				})
				expect(unlock.ok()).toBeTruthy()

				expect(await verify(generateCode(totpSecret))).toEqual(LOCKED)
			})

			test('should accept codes again once another user unlocks the account', async ({
				browser,
			}) => {
				const colleague = { email: 'colleague@domain.com', password: '123456' }
				const created = await app.request.post('/api/users', { data: colleague })
				expect(created.ok()).toBeTruthy()

				const context = await browser.newContext({ baseURL: app.baseURL })
				const login = await context.request.post('/api/users/login', { data: colleague })
				expect(login.ok()).toBeTruthy()

				const unlock = await context.request.post('/api/users/unlock', {
					data: { email: ADMIN.email },
				})
				expect(unlock.ok()).toBeTruthy()
				await context.close()

				expect(await verify(generateCode(totpSecret))).toEqual({ ok: true })
			})
		})
	},
)
