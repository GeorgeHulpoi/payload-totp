import { expect } from '@playwright/test'

import { test, useApp } from './fixtures'
import { SETUP_URL } from './helpers/constants'

test.describe('create first user', () => {
	test.describe('forceSetup is false', () => {
		const app = useApp()

		test('field should be not visible', async () => {
			await expect(app.page.getByText('Authenticator app')).not.toBeVisible()
			await expect(app.totpField).not.toBeVisible()
		})

		test('should redirect to dashboard after signup', async () => {
			await app.createFirstUser()
			await expect(app.page).toHaveTitle('Dashboard - Payload')
		})
	})

	test.describe('forceSetup is true', () => {
		const app = useApp({ forceSetup: true })

		test('field should be not visible', async () => {
			await expect(app.page.getByText('Authenticator app')).not.toBeVisible()
			await expect(app.totpField).not.toBeVisible()
		})

		test('should redirect to setup page after signup', async () => {
			await app.createFirstUser()
			await expect(app.page).toHaveURL(SETUP_URL)
		})
	})
})
