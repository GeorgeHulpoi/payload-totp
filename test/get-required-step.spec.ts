import type { PayloadTOTPConfig, UserWithTotp } from '../src/types'

import { getRequiredStep } from '../src/utilities/getRequiredStep'

const unenrolled = { id: 'user-1', _strategy: 'local-jwt', collection: 'users', hasTotp: false }
const enrolled = { ...unenrolled, hasTotp: true }

describe('getRequiredStep', () => {
	test.each([
		['nothing once a code was entered', { ...enrolled, _strategy: 'totp' }, false, undefined],
		['nothing from an API key', { ...enrolled, _strategy: 'api-key' }, false, undefined],
		[
			'nothing from an API key, with forceSetup',
			{ ...unenrolled, _strategy: 'api-key' },
			true,
			undefined,
		],
		['a code from an enrolled user', enrolled, false, 'code'],
		['a code from an enrolled user, with forceSetup', enrolled, true, 'code'],
		['nothing from a user who has not enrolled', unenrolled, false, undefined],
		['the setup from them, with forceSetup', unenrolled, true, 'setup'],
		[
			'nothing from a user of another auth collection, who cannot enroll',
			{ ...unenrolled, collection: 'customers' },
			true,
			undefined,
		],
		[
			'the setup from a user whose collection is unknown',
			{ ...unenrolled, collection: undefined },
			true,
			'setup',
		],
	])('requires %s', (_, user, forceSetup, expected) => {
		const pluginOptions: PayloadTOTPConfig = { collection: 'users', forceSetup }

		expect(getRequiredStep(pluginOptions, user as unknown as UserWithTotp)).toBe(expected)
	})
})
