import { expect } from '@playwright/test'

import { test, useApp } from './fixtures'
import { DASHBOARD_URL } from './helpers/constants'

test.describe(
	'verify view with an already-verified session',
	{
		annotation: {
			type: 'issue',
			description: 'https://github.com/GeorgeHulpoi/payload-totp/issues/72',
		},
	},
	() => {
		const app = useApp({ forceSetup: true })
		let totpCookieValue: string

		test.beforeAll(async () => {
			await app.signUp()
			await app.setupTotp()

			totpCookieValue = (await app.totpCookie())?.value ?? ''
			expect(totpCookieValue).not.toEqual('')
		})

		test('should send a verified session back to the dashboard', async () => {
			await app.page.goto('/admin/verify-totp')
			await expect(app.page).toHaveURL(DASHBOARD_URL)
		})

		test('should send a session trusted by a surviving cookie back to the dashboard', async () => {
			// A "remember this device" setup keeps the TOTP cookie across logins, so the
			// second factor is already satisfied by the time the verify view renders.
			await app.page.goto('/admin')
			await app.logout()
			await app.login()

			await app.context.addCookies([
				{ name: 'payload-totp', url: app.baseURL, value: totpCookieValue },
			])

			await app.page.goto('/admin/verify-totp')
			await expect(app.page).toHaveURL(DASHBOARD_URL)
		})
	},
)
