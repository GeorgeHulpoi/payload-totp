import { expect } from '@playwright/test'

import { test, useApp } from './fixtures'

test.describe('api key', () => {
	const app = useApp({ forceSetup: true })
	let apiKey: string

	test.beforeAll(async () => {
		await app.signUp()
		await app.setupTotp()
		await app.page.goto('/admin/account')

		await app.page.locator('#field-enableAPIKey').click()

		// Ticking the checkbox generates the key in the client, so the input is
		// briefly present but still empty. Reading it straight away intermittently
		// yields '' and the test then authenticates with a key the server never saw.
		const input = app.page.locator('input[name="apiKey"]')
		await expect(input).toHaveValue(/.+/)
		apiKey = await input.inputValue()

		// The generated key is only usable once the save request has persisted it,
		// and clicking Save does not wait for that. Without this the request below
		// races the write and intermittently authenticates against a stale user.
		await Promise.all([
			app.page.waitForResponse(
				(res) =>
					res.request().method() === 'PATCH' &&
					res.url().includes(`${app.baseURL}/api/users/`) &&
					res.ok(),
			),
			app.page.getByRole('button', { name: 'Save' }).click(),
		])
	})

	test('should bypass TOTP when API key is provided', async ({ browser }) => {
		const context = await browser.newContext({ baseURL: app.baseURL })

		const withoutKey = await context.request.get('/api/users')
		expect(withoutKey.status()).toBe(403)

		const withKey = await context.request.get('/api/users', {
			headers: { Authorization: `users API-Key ${apiKey}` },
		})
		expect(withKey.status()).toBe(200)

		await context.close()
	})
})
