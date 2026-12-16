import { expect, type Page } from '@playwright/test'

import { test, useApp } from './fixtures'

/**
 * The verify and setup forms used to call `location.replace(back)` with `back` straight
 * from the query string. Through Payload's login redirect, a link to
 * `/admin/login?redirect=/admin/verify-totp?back=javascript:…` ran script in the admin
 * origin as soon as a valid code was entered, and an absolute `back` was an open redirect.
 */
const xss = 'javascript:alert(document.domain)'

const verifyURL = (back: string) => `/admin/verify-totp?back=${encodeURIComponent(back)}`

function recordDialogs(page: Page) {
	const dialogs: string[] = []

	page.on('dialog', async (dialog) => {
		dialogs.push(dialog.message())
		await dialog.dismiss()
	})

	return dialogs
}

test.describe('back parameter on the verify view', () => {
	// Each test logs in again, so they don't depend on one another.
	const app = useApp({}, { mode: 'default' })
	let totpSecret: string
	let dialogs: string[]

	test.beforeAll(async () => {
		dialogs = recordDialogs(app.page)

		await app.signUp()
		totpSecret = await app.setupTotp()
	})

	test.beforeEach(async () => {
		dialogs.length = 0

		await app.logout()
		await app.login()
	})

	test('does not run a javascript: back', async () => {
		await app.page.goto(verifyURL(xss))

		await app.promptTotp(totpSecret)
		expect(dialogs).toEqual([])
	})

	test('does not redirect to another site', async () => {
		await app.page.goto(verifyURL('https://example.invalid/'))

		await app.promptTotp(totpSecret)
	})

	test('without a back goes to the admin root, not the previous page', async () => {
		await app.page.goto('about:blank')
		await app.page.goto('/admin/verify-totp')

		await app.promptTotp(totpSecret)
	})

	test('still returns to an admin page', async () => {
		await app.page.goto(verifyURL('/admin/account'))

		await app.promptTotp(totpSecret, { expectedURL: '/admin/account' })
	})
})

test.describe('back parameter on the setup view', () => {
	const app = useApp()

	test.beforeAll(async () => {
		await app.signUp()
	})

	test('does not run a javascript: back', async () => {
		const dialogs = recordDialogs(app.page)

		await app.setupTotp({ back: xss, expectedURL: '/admin' })

		expect(dialogs).toEqual([])
	})
})

test.describe('setup started from the account page', () => {
	const app = useApp()

	test.beforeAll(async () => {
		await app.signUp()
	})

	test('returns to the account page', async () => {
		await app.page.goto('/admin/account')
		await app.setupLink.click({ force: true })
		await app.page.waitForURL(/\/admin\/setup-totp\?back=%2Fadmin%2Faccount$/)

		await app.enterSetupCode()
		await app.page.waitForURL('/admin/account')
	})
})
