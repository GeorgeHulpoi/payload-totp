import { type APIResponse, expect } from '@playwright/test'

import type { App } from './app'
import { test, useApp } from './fixtures'
import { SETUP_URL } from './helpers/constants'

const ME_REQUESTS = [
	{
		title: 'GET /api/account/me',
		me: (body: any) => body,
		send: (app: App) => app.request.get('/api/users/me'),
		withheld: undefined,
	},
	{
		title: 'GraphQL meUser',
		me: (body: any) => body.data.meUser,
		send: (app: App) =>
			app.request.post('/api/graphql', {
				data: { query: `query { meUser { user { email, totpSecret }, strategy }}` },
			}),
		withheld: null,
	},
]

function testMe(app: App, strategy: 'default' | 'totp') {
	for (const { me, send, title, withheld } of ME_REQUESTS) {
		test.describe(title, () => {
			test.describe.configure({ mode: 'serial' })

			let res: APIResponse
			let body: unknown

			test.beforeAll(async () => {
				res = await send(app)

				if (res.ok()) {
					body = await res.json()
				}
			})

			test('response should be ok', () => {
				expect(res.ok()).toBeTruthy()
			})

			test(`user should be logged in with ${strategy} strategy`, () => {
				expect(me(body).user).toBeTruthy()

				if (strategy === 'totp') {
					expect(me(body).strategy).toBe('totp')
				} else {
					expect(me(body).strategy).not.toBe('totp')
				}
			})

			test('should not include totpSecret', () => {
				expect(me(body).user.totpSecret).toBe(withheld)
			})
		})
	}
}

test.describe('account', () => {
	test.describe('user have TOTP configured', () => {
		test.describe('forceSetup is true', () => {
			const app = useApp({ forceSetup: true }, { mode: 'default' })

			test.beforeAll(async () => {
				await app.signUp()
				await app.setupTotp()
				await app.page.goto('/admin/account')
			})

			test('setup button should not be visible', async () => {
				await expect(app.setupLink).not.toBeVisible()
			})

			test('remove button should not be visible', async () => {
				await expect(app.removeButton).not.toBeVisible()
			})

			test('should have Configured span', async () => {
				const span = app.page.getByText('Configured')
				await expect(span).toBeVisible()
				await expect(app.totpField.filter({ has: span })).toHaveCount(1)
			})

			testMe(app, 'totp')
		})

		test.describe('forceSetup is false', () => {
			const app = useApp({}, { mode: 'default' })

			test.beforeAll(async () => {
				await app.signUp()
				await app.setupTotp()
				await app.page.goto('/admin/account')
			})

			test('setup button should not be visible', async () => {
				await expect(app.setupLink).not.toBeVisible()
			})

			test('remove button should be visible', async () => {
				await expect(app.removeButton).toBeVisible()
			})

			test('should have Configured span', async () => {
				const span = app.page.getByText('Configured')
				await expect(span).toBeVisible()
				await expect(app.totpField.filter({ has: span })).toHaveCount(1)
			})

			testMe(app, 'totp')
		})
	})

	test.describe("user doesn't have TOTP configured", () => {
		test.describe('forceSetup is true', () => {
			const app = useApp({ forceSetup: true }, { mode: 'default' })

			test.beforeAll(async () => {
				await app.signUp()
			})

			test('should redirect to setup page', async () => {
				await app.page.goto('/admin/account')
				await expect(app.page).toHaveURL(SETUP_URL)
			})

			testMe(app, 'default')
		})

		test.describe('forceSetup is false', () => {
			const app = useApp({}, { mode: 'default' })

			test.beforeAll(async () => {
				await app.signUp()
				await app.page.goto('/admin/account')
			})

			test('setup button should be visible', async () => {
				await expect(app.setupLink).toBeVisible()
			})

			test('click should go to setup page', async () => {
				await app.setupLink.click({ force: true })
				await app.page.waitForURL(SETUP_URL)
				await expect(app.page).toHaveURL(SETUP_URL)
				await app.page.goto('/admin/account')
			})

			test('remove button should not be visible', async () => {
				await expect(app.removeButton).not.toBeVisible()
			})

			test('should not have Configured span', async () => {
				const span = app.page.getByText('Configured')
				await expect(span).not.toBeVisible()
				await expect(app.totpField.filter({ has: span })).toHaveCount(0)
			})

			testMe(app, 'default')
		})
	})
})
