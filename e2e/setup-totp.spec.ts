import { expect } from '@playwright/test'
import { Secret } from 'otpauth'

import { test, useApp } from './fixtures'
import { MESSAGES } from './helpers/constants'
import { okBody } from './helpers/okBody'
import { generateCode, typeCode } from './helpers/totp'

test.describe('Setup TOTP', () => {
	test.describe('Dashboard', () => {
		for (const forceSetup of [true, false]) {
			test.describe(`forceSetup is ${forceSetup}`, () => {
				const app = useApp({ forceSetup })

				test.beforeAll(async () => {
					await app.signUp()
					await app.page.goto('/admin/setup-totp')
				})

				test('should see QR', async () => {
					await expect(app.page.getByAltText('2FA QR Code')).toBeVisible()
				})

				test('wrong token should show an error', async () => {
					await typeCode(app.codeInput, '000000')

					await expect(app.page.getByText(MESSAGES.incorrectCode)).toBeVisible()
				})

				test.describe('after PIN verification', () => {
					test('should redirect back after input', async () => {
						await app.page
							.getByRole('button', { name: MESSAGES.addCodeManually })
							.click()
						const totpSecret = await app.page.getByRole('code').textContent()
						const code = generateCode(totpSecret || '')

						await app.codeInput.focus()
						await app.page.evaluate((text) => navigator.clipboard.writeText(text), code)
						await app.codeInput.press('ControlOrMeta+v')
						await expect(app.page).toHaveURL('/admin')
					})

					test('auth strategy should be totp', async () => {
						const me = await okBody(await app.request.get('/api/users/me'))
						expect(me.user).toBeTruthy()
						expect(me.strategy).toBe('totp')
					})

					test('payload-totp cookie should be set', async () => {
						expect(await app.totpCookie()).toBeDefined()
					})
				})

				test.describe('when user has TOTP configured', () => {
					test('should redirect to main page when navigating to setup page', async () => {
						await app.page.goto('/admin/setup-totp')
						await expect(app.page).toHaveURL('/admin')
					})
				})
			})
		}
	})

	test.describe('API', () => {
		const app = useApp()

		const setup = (data: unknown) => app.request.post('/api/setup-totp', { data })

		test.describe('user is not logged in', () => {
			test('should response error', async () => {
				expect(await okBody(await setup({}))).toEqual({
					message: MESSAGES.unauthorized,
					ok: false,
				})
			})
		})

		test.describe('user is logged in', () => {
			test.beforeAll(async () => {
				await app.signUp()
			})

			test.describe('should response error', () => {
				test('when body is not JSON', async () => {
					expect(await okBody(await setup('test'))).toEqual({
						message: MESSAGES.error,
						ok: false,
					})
				})

				test('when body is not valid', async () => {
					const body = { secret: 111111111, token: 123456 }
					expect(await okBody(await setup(body))).toEqual({
						message: MESSAGES.error,
						ok: false,
					})
				})

				test('when token is not valid', async () => {
					const body = { secret: 'secret', token: '123456' }
					expect(await okBody(await setup(body))).toEqual({
						message: MESSAGES.incorrectCode,
						ok: false,
					})
				})
			})

			test('should return ok when token is valid', async () => {
				const secret = new Secret({ size: 32 }).base32
				const body = { secret, token: generateCode(secret) }
				expect(await okBody(await setup(body))).toEqual({ ok: true })
			})

			test('should response error when user already has TOTP', async () => {
				const body = { secret: 111111111, token: 123456 }
				expect(await okBody(await setup(body))).toEqual({
					message: MESSAGES.alreadySet,
					ok: false,
				})
			})
		})
	})
})
