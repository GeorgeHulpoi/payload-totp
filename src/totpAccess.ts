import type { Access, BasePayload, Where } from 'payload'

import type { UserWithTotp } from './types.js'

import { getRequiredStep } from './utilities/getRequiredStep.js'

export type TotpAccessOptions = {
	/**
	 * With `forceSetup`, a user who has not set TOTP up yet is denied everything. This keeps
	 * their own document readable, for the TOTP collection's `read`: Payload's `me` operation
	 * reads it with access enforced, and the admin needs `me` to show the setup view.
	 */
	allowOwnDocumentDuringSetup?: boolean
}

export const totpAccess: (innerAccess?: Access, options?: TotpAccessOptions) => Access = (
	innerAccess,
	options = {},
) => {
	return async (args) => {
		const {
			req: {
				payload: {
					config: {
						custom: {
							totp: { pluginOptions },
						},
					},
				},
				user,
			},
		} = args as unknown as { req: { payload: BasePayload; user: UserWithTotp } }

		// A disabled plugin has to be transparent, so a `totpAccess` applied by hand
		// behaves like the function it wraps -- including for anonymous requests, which
		// is what a collection with public `read` access relies on. Without an inner
		// function it falls back to Payload's own default rather than opening up.
		if (pluginOptions.disabled) {
			return innerAccess ? innerAccess(args) : Boolean(user)
		}

		if (!user) {
			return false
		}

		if (pluginOptions.disableAccessWrapper) {
			return innerAccess ? innerAccess(args) : true
		}

		const requiredStep = getRequiredStep(pluginOptions, user)

		if (!requiredStep) {
			return innerAccess ? innerAccess(args) : true
		}

		// Held back until the code is entered or TOTP is set up -- the setup endpoint writes the
		// secret with access overridden -- except for their own document during setup, where that
		// is allowed.
		if (requiredStep !== 'setup' || !options.allowOwnDocumentDuringSetup) {
			return false
		}

		const result = innerAccess ? await innerAccess(args) : true
		const ownDocument: Where = { id: { equals: user.id } }

		if (!result) {
			return false
		}

		return result === true ? ownDocument : { and: [result, ownDocument] }
	}
}
