import { expect } from '@playwright/test'

import { test, useApp } from './fixtures'
import { DASHBOARD_URL, VERIFY_URL } from './helpers/constants'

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

		test('should ask for a code when the cookie is from an earlier session', async () => {
			await app.page.goto('/admin')
			await app.logout()
			await app.login()

			await app.context.addCookies([
				{ name: 'payload-totp', url: app.baseURL, value: totpCookieValue },
			])

			await app.page.goto('/admin')
			await expect(app.page).toHaveURL(VERIFY_URL)
			await expect(app.codeInput).toBeVisible()
		})
	},
)
