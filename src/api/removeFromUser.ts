import type { PayloadHandler } from 'payload'

import type { PayloadTOTPConfig } from '../types.js'

import { resetCodeAttempts } from '../utilities/codeAttempts.js'
import { findUpdatableUser } from '../utilities/findUpdatableUser.js'
import { isAdministrator } from '../utilities/isAdministrator.js'

/**
 * Removes the TOTP of another user, named by the `id` route parameter, without a code.
 *
 * It works with `forceSetup` too, where that user has to set TOTP up again at the next login.
 */
export function removeFromUserHandler(pluginOptions: PayloadTOTPConfig) {
	const handler: PayloadHandler = async (req) => {
		const { payload, user } = req
		const { collection } = pluginOptions

		if (!user || user.collection !== collection) {
			return Response.json({ message: req.t('error:unauthorized'), ok: false })
		}

		const target = (await isAdministrator({ pluginOptions, req }))
			? await findUpdatableUser({
					id: req.routeParams?.id as string,
					collection,
					req,
				})
			: undefined

		// Removing your own TOTP takes a code, so it stays with `/remove-totp`. This compares the
		// ID of the document found: the route parameter may be the same ID in another case.
		//
		// All of these get the same answer, so IDs can't be probed.
		if (!target || String(target.id) === String(user.id)) {
			return Response.json({
				message: req.t('error:notAllowedToPerformAction'),
				ok: false,
			})
		}

		if (target.hasTotp) {
			// With `req`, the project's own hooks see who removed it.
			await payload.update({
				id: target.id,
				collection,
				data: {
					totpSecret: null,
				},
				overrideAccess: true,
				req,
				// eslint-disable-next-line @typescript-eslint/no-explicit-any
			} as any) // TODO: Report this to Payload
		}

		// Also without TOTP, so a call that failed halfway can be repeated.
		await resetCodeAttempts(payload, target.id)

		return Response.json({ ok: true })
	}

	return handler
}
