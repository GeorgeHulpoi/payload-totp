import type { FieldHook, TypedUser } from 'payload'

import type { PayloadTOTPConfig } from '../types.js'

import { getTotpSecret } from '../utilities/getTotpSecret.js'

export const setHasTotp: (pluginOptions: PayloadTOTPConfig) => FieldHook =
	(pluginOptions) =>
	async ({ collection, data, req }) => {
		// This runs in the `afterRead` of every user read, inside the operation's transaction.
		// Pass `req` so the secret read joins it rather than taking a second pool connection,
		// which deadlocks the pool under a burst of logins or refreshes. See GHSA-9qjh-q92h-hw4c.
		const totpSecret = await getTotpSecret({
			collection: collection?.slug || pluginOptions.collection,
			payload: req.payload,
			req,
			user: data as TypedUser,
		})

		return Boolean(totpSecret)
	}
