import type { AuthStrategy } from 'payload'

import jwt from 'jsonwebtoken'
import { cookies } from 'next/headers.js'

import type { AuthenticatedUser, TotpTokenPayload } from './types.js'

import { TOTP_STRATEGY_NAME } from './constants.js'
import { isCurrentEnrollment } from './utilities/enrollment.js'

export const strategy: AuthStrategy = {
	name: TOTP_STRATEGY_NAME,
	authenticate: async (args) => {
		const { payload } = args
		const cookieStore = await cookies()
		const token = cookieStore.get(`${payload.config.cookiePrefix}-totp`)

		if (!token) {
			return {
				user: null,
			}
		}

		// Missing from the cookies of earlier versions.
		let enrollment: string | undefined
		let sid: string | undefined
		let userId: number | string
		let originalStrategyName: string

		try {
			const result = jwt.verify(token.value, payload.secret) as TotpTokenPayload

			enrollment = result.enrollment
			sid = result.sid
			userId = result.userId
			originalStrategyName = result.originalStrategy
		} catch (err) {
			payload.logger.warn({ err }, 'Rejecting TOTP cookie: token could not be verified.')

			return {
				user: null,
			}
		}

		// A cookie naming this strategy would make it delegate to itself with the same
		// args, without a termination condition, until the heap is exhausted.
		if (originalStrategyName === TOTP_STRATEGY_NAME) {
			payload.logger.warn(
				`Rejecting TOTP cookie: it names "${TOTP_STRATEGY_NAME}" as its original strategy, which would recurse until the heap is exhausted.`,
			)

			return {
				user: null,
			}
		}

		const originalStrategy = payload.authStrategies.find(
			(strategy) => strategy.name === originalStrategyName,
		)

		if (!originalStrategy) {
			return {
				user: null,
			}
		}

		const result = await originalStrategy.authenticate(args)
		const user = result.user as AuthenticatedUser | null

		// A code verifies the session it was entered in. Without the session, a copy of the cookie
		// would outlive the logout and verify whoever logs in next with only the password.
		if (
			user?.id === userId &&
			user._sid === sid &&
			(await isCurrentEnrollment({ enrollment, payload, user }))
		) {
			return {
				user: {
					...user,
					_strategy: 'totp',
				},
			}
		} else {
			return {
				user: null,
			}
		}
	},
}
