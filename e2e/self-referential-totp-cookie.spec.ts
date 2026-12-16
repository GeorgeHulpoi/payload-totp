import { expect } from '@playwright/test'
import crypto from 'crypto'
import jwt from 'jsonwebtoken'

import { test, useApp } from './fixtures'
import { VERIFY_URL } from './helpers/constants'
import { PAYLOAD_SECRET } from './server'

// Payload does not sign with PAYLOAD_SECRET directly — it derives `payload.secret`
// from it. A cookie signed with the raw value would be rejected as malformed, and
// this test would pass without ever exercising the self-reference guard.
const SIGNING_SECRET = crypto.createHash('sha256').update(PAYLOAD_SECRET).digest('hex').slice(0, 32)

test.describe('self-referential totp cookie', () => {
	const app = useApp({ forceSetup: true })
	let totpSecret: string

	test.beforeAll(async () => {
		await app.signUp()
		totpSecret = await app.setupTotp()
	})

	test('should reject a cookie naming the TOTP strategy instead of hanging', async () => {
		const meBefore = await app.request.get('/api/users/me')
		const userId = (await meBefore.json()).user.id

		await app.context.clearCookies({ name: 'payload-totp' })
		await app.context.addCookies([
			{
				name: 'payload-totp',
				url: app.baseURL,
				value: jwt.sign({ originalStrategy: 'totp', userId }, SIGNING_SECRET, {
					expiresIn: 7200,
				}),
			},
		])

		// Without a self-reference guard this never returns: the strategy delegates
		// to itself with the same args until the heap is exhausted. Guarded, the
		// cookie authenticates nobody and access is denied promptly instead.
		const me = await app.request.get('/api/users/me', { timeout: 15000 })
		expect(me.status()).toBe(403)

		// The rejected cookie falls back to local-jwt, so the session is no longer
		// TOTP-verified and access is withheld until the user verifies again.
		await app.page.goto('/admin')
		await expect(app.page).toHaveURL(VERIFY_URL)

		// Verifying again must mint a healthy cookie, not another self-referential one.
		await app.promptTotp(totpSecret)

		const totpCookie = await app.totpCookie()
		expect(totpCookie).toBeDefined()

		const decoded = jwt.verify(totpCookie!.value, SIGNING_SECRET) as {
			originalStrategy: string
		}
		expect(decoded.originalStrategy).not.toBe('totp')
	})
})
