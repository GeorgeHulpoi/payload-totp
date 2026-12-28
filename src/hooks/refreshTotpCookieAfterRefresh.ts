import type { CollectionAfterRefreshHook } from 'payload'

import { setCookie } from '../setCookie.js'
import { readTotpCookie } from '../utilities/readTotpCookie.js'

export const refreshTotpCookieAfterRefresh: CollectionAfterRefreshHook = async ({
	collection,
	req,
}) => {
	const user = req.user

	if (!user) {
		return
	}

	// Only an existing, trustworthy cookie is refreshed. Writing one here for a user
	// who never verified would grant TOTP-verified status without verification.
	// `req` is passed so the enrollment read joins this refresh's transaction instead of
	// taking a second pool connection, which deadlocks the pool. See GHSA-9qjh-q92h-hw4c.
	const decoded = await readTotpCookie({ payload: req.payload, req, user })

	if (!decoded) {
		return
	}

	await setCookie({
		authConfig: collection.auth,
		cookiePrefix: req.payload.config.cookiePrefix,
		enrollment: decoded.enrollment,
		originalStrategy: decoded.originalStrategy,
		secret: req.payload.secret,
		user,
	})
}
