import { type APIResponse, expect } from '@playwright/test'

import { test, useApp } from './fixtures'
import { MESSAGES } from './helpers/constants'
import { okBody } from './helpers/okBody'
import { generateCode, typeCode } from './helpers/totp'

test.describe('remove totp', () => {
	test.describe('API', () => {
		test.describe('forceSetup is true', () => {
			const app = useApp({ forceSetup: true })

			test.beforeAll(async () => {
				await app.signUp()
				await app.setupTotp()
			})

			test('should restrict access', async () => {
				const res = await app.request.post('/api/remove-totp', {
					data: { token: '123456' },
				})
				expect(await okBody(res)).toEqual({ message: MESSAGES.unauthorized, ok: false })
			})
		})

		test.describe('forceSetup is false', () => {
			const app = useApp()

			const remove = (data: unknown) => app.request.post('/api/remove-totp', { data })

			test.beforeAll(async () => {
				await app.signUp()
				await app.page.goto('/admin/account')
			})

			test('should restrict access when not logged in', async ({ browser }) => {
				const guest = await browser.newContext({ baseURL: app.baseURL })
				const res = await guest.request.post('/api/remove-totp', {
					data: { token: '123456' },
				})
				expect(await okBody(res)).toEqual({ message: MESSAGES.unauthorized, ok: false })
				await guest.close()
			})

			test.describe('totp not set', () => {
				test('should restrict access', async () => {
					expect(await okBody(await remove({ token: '123456' }))).toEqual({
						message: MESSAGES.unauthorized,
						ok: false,
					})
				})
			})

			test.describe('totp set', () => {
				let totpSecret: string

				test.beforeAll(async () => {
					totpSecret = await app.setupTotp()
				})

				test.describe('should response error', () => {
					test('when body is not JSON', async () => {
						expect(await okBody(await remove('test'))).toEqual({
							message: MESSAGES.error,
							ok: false,
						})
					})

					test('when body is not valid', async () => {
						expect(await okBody(await remove({ token: 123456 }))).toEqual({
							message: MESSAGES.error,
							ok: false,
						})
					})

					test('when token is not valid', async () => {
						expect(await okBody(await remove({ token: '123456' }))).toEqual({
							message: MESSAGES.incorrectCode,
							ok: false,
						})
					})
				})

				test.describe(() => {
					let res: APIResponse

					test.beforeAll(async () => {
						res = await remove({ token: generateCode(totpSecret) })
					})

					test('should response ok', async () => {
						expect(await okBody(res)).toEqual({ ok: true })
					})

					test('should remove cookie', async () => {
						expect(await app.totpCookie()).toBeUndefined()
					})

					test('should no longer has TOTP set', async () => {
						const me = await okBody(await app.request.get('/api/users/me'))
						expect(me?.user?.hasTotp).toBeFalsy()
					})
				})
			})
		})
	})

	test.describe('Dashboard', () => {
		test.describe('forceSetup is true', () => {
			const app = useApp({ forceSetup: true })

			test.beforeAll(async () => {
				await app.signUp()
				await app.setupTotp()
				await app.page.goto('/admin/account')
			})

			test('remove button should not be visible', async () => {
				await expect(app.removeButton).not.toBeVisible()
			})
		})

		test.describe('forceSetup is false', () => {
			const app = useApp()

			test.beforeAll(async () => {
				await app.signUp()
				await app.page.goto('/admin/account')
			})

			test.describe('totp not set', () => {
				test('remove button should not be visible', async () => {
					await app.page.goto('/admin/account')
					await expect(app.removeButton).not.toBeVisible()
				})
			})

			test.describe('totp set', () => {
				let totpSecret: string

				test.beforeAll(async () => {
					totpSecret = await app.setupTotp()
					await app.page.goto('/admin/account')
				})

				test('remove button should be visible', async () => {
					await expect(app.removeButton).toBeVisible()
				})

				test.describe(() => {
					test.beforeAll(async () => {
						await app.removeButton.click()
					})

					test('should open modal', async () => {
						await expect(app.removeDialog).toBeVisible()
					})

					test('should contain title Verification', async () => {
						const title = app.page.getByText('Verification')
						await expect(title).toBeVisible()
						await expect(app.removeDialog.filter({ has: title })).toHaveCount(1)
					})

					test('should show error when token is incorrect', async () => {
						await typeCode(app.removeCodeInput, '000000')

						await expect(app.page.getByText(MESSAGES.incorrectCode)).toBeVisible()
					})

					test.describe(() => {
						test.beforeAll(async () => {
							await app.page.reload()
							await app.removeButton.click()
							await typeCode(app.removeCodeInput, generateCode(totpSecret))
						})

						test('should reload the page', async () => {
							await expect(app.page).toHaveURL('/admin/account')
						})

						test('should have Setup button visible', async () => {
							await expect(app.setupLink).toBeVisible()
						})

						test('payload-totp cookie should be deleted', async () => {
							expect(await app.totpCookie()).toBeUndefined()
						})

						test('auth strategy should be the default one', async () => {
							const me = await okBody(await app.request.get('/api/users/me'))
							expect(me.user).toBeTruthy()
							expect(me.strategy).toBe('local-jwt')
						})
					})
				})
			})
		})
	})
})
