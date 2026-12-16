import { expect } from '@playwright/test'

import { test, useApp } from './fixtures'
import { generateCode, typeCode } from './helpers/totp'

test.describe('Custom routes', () => {
	const app = useApp({ adminRoute: '/admin2', apiRoute: '/api2', serverURL: true })
	let totpSecret: string

	test('should redirect to dashboard after signup', async () => {
		await app.createFirstUser()
		await expect(app.page).toHaveURL('/admin2')
	})

	test('should set totp', async () => {
		totpSecret = await app.setupTotp()
		await app.page.goto('/admin2')
	})

	test('should remove totp', async () => {
		await app.page.goto('/admin2/account')
		await app.removeButton.click()
		await typeCode(app.removeCodeInput, generateCode(totpSecret))

		await expect(app.setupLink).toBeVisible()
	})
})
