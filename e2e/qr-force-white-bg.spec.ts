import { expect } from '@playwright/test'

import { test, useApp } from './fixtures'

test.describe('forceWhiteBackgroundOnQrCode option', () => {
	test.describe('when enabled', () => {
		const app = useApp({ forceWhiteBackgroundOnQrCode: true })

		test.beforeAll(async () => {
			await app.signUp()
			await app.page.goto('/admin/setup-totp')
		})

		test('QR image has forceWhiteBackground class', async () => {
			const qrImg = app.page.getByAltText('2FA QR Code')
			await expect(qrImg).toBeVisible()

			// CSS modules keep the local class name in the generated class
			await expect(qrImg).toHaveClass(/forceWhiteBackground/)
		})
	})

	test.describe('when disabled (default)', () => {
		const app = useApp()

		test.beforeAll(async () => {
			await app.signUp()
			await app.page.goto('/admin/setup-totp')
		})

		test('QR image does not have forceWhiteBackground class', async () => {
			const qrImg = app.page.getByAltText('2FA QR Code')
			await expect(qrImg).toBeVisible()

			const className = await qrImg.getAttribute('class')
			expect(className || '').not.toMatch(/forceWhiteBackground/)
		})
	})
})
