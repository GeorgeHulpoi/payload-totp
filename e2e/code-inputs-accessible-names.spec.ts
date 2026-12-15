import { expect, type Locator } from '@playwright/test'

import { en } from '../src/i18n/en.js'
import { test, useApp } from './fixtures'

const groupName = en.totpPlugin.setup.enterCode.replace('{digits}', '6')

async function expectNamedInputs(container: Locator) {
	const group = container.getByRole('group', { name: groupName })
	await expect(group).toBeVisible()

	for (let position = 1; position <= 6; position++) {
		await expect(
			group.getByRole('textbox', { exact: true, name: `${position} / 6` }),
		).toBeVisible()
	}

	await expect(container.locator('input[autocomplete="one-time-code"]')).toHaveAccessibleName(
		groupName,
	)
}

test.describe('code inputs accessible names', () => {
	const app = useApp()

	test.beforeAll(async () => {
		await app.signUp()
	})

	test('should name every input on the setup view', async () => {
		await app.page.goto('/admin/setup-totp')
		await expectNamedInputs(app.page.locator('body'))
	})

	test('should name every input in the remove dialog', async () => {
		await app.setupTotp()
		await app.page.goto('/admin/account')
		await app.removeButton.click()
		await expectNamedInputs(app.removeDialog)
	})

	test('should name every input on the verify view', async () => {
		await app.page.goto('/admin')
		await app.logout()
		await app.login()
		await expectNamedInputs(app.page.locator('body'))
	})
})
