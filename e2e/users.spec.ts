import { expect } from '@playwright/test'

import { test, useApp } from './fixtures'
import { ADMIN, SETUP_URL } from './helpers/constants'
import { okBody } from './helpers/okBody'

const USER_1 = { email: 'test1@domain.com', password: 'test1_pass' }
const USER_2 = { email: 'test2@domain.com', password: 'test2_pass' }

test.describe('users', () => {
	const app = useApp({ forceSetup: true }, { mode: 'default' })

	test.beforeAll(async () => {
		await app.signUp()
		const totpSecret = await app.setupTotp()

		await Promise.all([
			app.request.post('/api/users', { data: { ...USER_1, totpSecret: '123' } }),
			app.request.post('/api/users', { data: { ...USER_2, totpSecret: '456' } }),
		])

		for (const user of [USER_1, USER_2]) {
			await app.logout()
			await app.login({ expectedURL: SETUP_URL, user })
			await app.setupTotp()
		}

		await app.logout()
		await app.login()
		await app.promptTotp(totpSecret)
	})

	test.describe('API', () => {
		test('should not expose totpSecret and hasTotp', async () => {
			const { docs, totalDocs } = await okBody(await app.request.get('/api/users'))
			expect(totalDocs).toEqual(3)

			for (const doc of docs) {
				expect(doc.totpSecret).toBeUndefined()

				if (doc.email !== ADMIN.email) {
					expect(doc.hasTotp).toBeUndefined()
				}
			}
		})
	})

	test.describe('GraphQL', () => {
		test('should not expose totpSecret and hasTotp', async () => {
			const res = await app.request.post('/api/graphql', {
				data: {
					query: `query { Users { docs { email, totpSecret, hasTotp }, totalDocs } }`,
				},
			})
			const { docs, totalDocs } = (await okBody(res)).data.Users
			expect(totalDocs).toEqual(3)

			for (const doc of docs) {
				expect(doc.totpSecret).toBeNull()

				if (doc.email !== ADMIN.email) {
					expect(doc.hasTotp).toBeNull()
				}
			}
		})
	})

	test.describe('Dashboard', () => {
		test.describe('Collection page', () => {
			test.beforeAll(async () => {
				await app.page.goto('/admin/collections/users')
			})

			test('should not be available totpSecret and hasTotp in Columns', async () => {
				await app.page.locator('button:has-text("Columns")').click()

				await expect(app.page.locator('button:has-text("Has Totp")')).not.toBeVisible()
				await expect(app.page.locator('button:has-text("Totp Secret")')).not.toBeVisible()
			})

			test('should not see other user private fields', async () => {
				// The two test users are created concurrently, so which one the list
				// sorts first is a race. Match the row by its email rather than by
				// position, which would leave the test dependent on that race.
				await app.page
					.locator('css=.table tbody tr')
					.filter({ hasText: USER_1.email })
					.locator('a')
					.click()

				await app.page.waitForURL(/^.*?\/admin\/collections\/users\/[a-zA-Z0-9]*$/)

				await expect(app.totpField).not.toBeVisible()
			})
		})
	})
})
