import { expect } from '@playwright/test'

import { test, useApp } from './fixtures'
import { okBody } from './helpers/okBody'

const tokenExpirationSeconds = 5

test.describe('auto refresh', () => {
	test.describe('when autoRefresh is enabled', () => {
		const app = useApp({
			autoRefresh: true,
			forceSetup: true,
			tokenExpiration: tokenExpirationSeconds,
		})

		test.beforeAll(async () => {
			await app.signUp()
			await app.setupTotp()
		})

		test('should refresh TOTP cookie on token refresh', async () => {
			const before = await app.totpCookie()
			expect(before).toBeDefined()

			await app.page.waitForTimeout(1000)

			const refresh = await app.request.post('/api/users/refresh-token?refresh')
			expect(refresh.ok()).toBeTruthy()

			const after = await app.totpCookie()
			expect(after).toBeDefined()
			expect(after!.value).not.toBe(before!.value)
			expect(after!.expires).toBeGreaterThan(before!.expires)

			const nowSeconds = Date.now() / 1000
			const waitSeconds = Math.max(before!.expires + 1 - nowSeconds, 0)
			await app.page.waitForTimeout(waitSeconds * 1000)

			const me = await okBody(await app.request.get('/api/users/me'))
			expect(me.user).toBeTruthy()
		})
	})

	test.describe('when autoRefresh is disabled', () => {
		const app = useApp({
			autoRefresh: false,
			forceSetup: true,
			tokenExpiration: tokenExpirationSeconds,
		})

		test.beforeAll(async () => {
			await app.signUp()
			await app.setupTotp()
		})

		test('should log out after token expiration', async () => {
			await app.page.goto('/')
			await app.page.waitForTimeout((tokenExpirationSeconds + 1) * 1000)

			const me = await okBody(await app.request.get('/api/users/me'))
			expect(me.user).toBeNull()

			await app.page.goto('/admin')
			await expect(app.page.getByLabel('Email')).toBeVisible()
		})
	})
})
