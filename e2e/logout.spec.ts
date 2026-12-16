import { expect } from '@playwright/test'

import { test, useApp } from './fixtures'

test.describe('Log out', () => {
	const app = useApp()

	test.beforeAll(async () => {
		await app.signUp()
		await app.setupTotp()
		await app.page.goto('/admin/account')
	})

	test('should remove totp cookie', async () => {
		await app.logout()
		expect(await app.totpCookie()).toBeUndefined()
	})
})
