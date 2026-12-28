import { expect } from '@playwright/test'

import { test, useApp } from './fixtures'
import { okBody } from './helpers/okBody'

test.describe('Log out', () => {
	const app = useApp()
	let totpCookieValue: string

	const me = () => app.request.get('/api/users/me')

	test.beforeAll(async () => {
		await app.signUp()
		await app.setupTotp()
		await app.page.goto('/admin/account')

		totpCookieValue = (await app.totpCookie())?.value ?? ''
		expect(totpCookieValue).not.toEqual('')
		expect((await okBody(await me())).strategy).toBe('totp')
	})

	test('should remove totp cookie', async () => {
		await app.logout()
		expect(await app.totpCookie()).toBeUndefined()
	})

	test.describe('a copy of the totp cookie', () => {
		test.beforeAll(async () => {
			await app.login()
		})

		test.beforeEach(async () => {
			await app.context.addCookies([
				{ name: 'payload-totp', url: app.baseURL, value: totpCookieValue },
			])
		})

		test('should not verify the next session', async () => {
			expect((await me()).status()).toBe(403)
		})

		test('should not be renewed for the next session', async () => {
			const refresh = await app.request.post('/api/users/refresh-token')
			expect(refresh.ok()).toBeTruthy()

			expect((await app.totpCookie())?.value).toBe(totpCookieValue)
			expect((await me()).status()).toBe(403)
		})
	})
})
