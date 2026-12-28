import type { PayloadRequest } from 'payload'

import type { PayloadTOTPConfig, UserWithTotp } from '../types.js'

import { getRequiredStep } from './getRequiredStep.js'

type Args = {
	pluginOptions: PayloadTOTPConfig
	req: PayloadRequest
}

/**
 * Whether this session may manage the TOTP of other users.
 *
 * It holds with `disableAccessWrapper` too. That option is about the access functions of the
 * collections; skipping the required step here would let a session that only has the password
 * remove everyone's TOTP.
 */
export async function isAdministrator({ pluginOptions, req }: Args): Promise<boolean> {
	const { canAdministrate, collection } = pluginOptions
	const user = req.user as null | UserWithTotp

	if (!canAdministrate || !user || user.collection !== collection) {
		return false
	}

	if (getRequiredStep(pluginOptions, user)) {
		return false
	}

	// Only `true` counts: a `Where`, as access functions may return, is truthy as well.
	return (await canAdministrate({ req, user })) === true
}
