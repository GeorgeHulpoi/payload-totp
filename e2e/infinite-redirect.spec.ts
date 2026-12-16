import { expect } from '@playwright/test'

import { test, useApp } from './fixtures'
import { VERIFY_URL } from './helpers/constants'

test.describe(
	'Infinite redirect',
	{
		annotation: {
			type: 'issue',
			description: 'https://github.com/GeorgeHulpoi/payload-totp/issues/35',
		},
	},
	() => {
		const app = useApp({ forceSetup: true })

		test.beforeAll(async () => {
			await app.signUp()
			await app.setupTotp()
			await app.logout()
			await app.login()
		})

		test('should not redirect', async () => {
			await app.page.reload()
			await expect(app.page).toHaveURL(VERIFY_URL)
		})
	},
)
