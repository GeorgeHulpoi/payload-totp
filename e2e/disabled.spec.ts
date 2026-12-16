import { expect } from '@playwright/test'

import { test, useApp } from './fixtures'

/**
 * `disabled` used to be a no-op: declared on `PayloadTOTPConfig` and documented,
 * but never read. Paired with `forceSetup`, which is the reported use case of
 * opting out locally while hosted environments keep enforcing TOTP, every login
 * still landed on the setup page.
 */
test.describe('disabled', () => {
	const app = useApp({ disabled: true, forceSetup: true })

	test('should redirect to dashboard after signup, not to the setup page', async () => {
		await app.createFirstUser()

		await expect(app.page).toHaveTitle('Dashboard - Payload')
	})

	test('field should be not visible on the account page', async () => {
		await app.page.goto('/admin/account')

		await expect(app.page.getByText('Authenticator app')).not.toBeVisible()
		await expect(app.totpField).not.toBeVisible()
	})

	test('setup view should not be registered', async () => {
		await app.page.goto('/admin/setup-totp')

		await expect(app.page.getByRole('button', { name: 'Add code manually' })).not.toBeVisible()
	})

	test('verify view should not be registered', async () => {
		await app.page.goto('/admin/verify-totp')

		await expect(app.page.locator('css=input[type="text"]')).not.toBeVisible()
	})

	test('should stay signed in across a reload', async () => {
		await app.page.goto('/admin')

		await expect(app.page).toHaveTitle('Dashboard - Payload')
	})
})
