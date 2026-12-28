import type { PayloadTOTPConfig, UserWithTotp } from '../types.js'

/**
 * The step a logged-in session is still required to complete before it counts as verified:
 * entering a code, setting TOTP up, or none.
 */
export function getRequiredStep(
	pluginOptions: PayloadTOTPConfig,
	user: UserWithTotp,
): 'code' | 'setup' | undefined {
	// Verified with a code in this session, or authenticated by an API key, which TOTP
	// does not apply to.
	if (user._strategy === 'totp' || user._strategy === 'api-key') {
		return undefined
	}

	// Enrolled, but this session has not entered a code yet.
	if (user.hasTotp) {
		return 'code'
	}

	// Not enrolled. Without `forceSetup` that is up to the user, and a user of another auth
	// collection cannot enroll at all. One whose collection is unknown is held back.
	const otherCollection =
		Boolean(user.collection) && user.collection !== pluginOptions.collection

	return pluginOptions.forceSetup && !otherCollection ? 'setup' : undefined
}
