/**
 * `isAdministrator` is the only caller of `canAdministrate`, and what it lets through can strip
 * everyone's second factor.
 */

import type { PayloadRequest } from 'payload'

import type { PayloadTOTPConfig } from '../src/types'

jest.mock('../src/utilities/getRequiredStep', () => ({ getRequiredStep: jest.fn() }))

import { getRequiredStep } from '../src/utilities/getRequiredStep'
import { isAdministrator } from '../src/utilities/isAdministrator'

const admin = { id: 'admin-1', collection: 'users' }

const canAdministrate = jest.fn()

const ask = ({
	options,
	user = admin,
}: { options?: Partial<PayloadTOTPConfig>; user?: null | object } = {}) =>
	isAdministrator({
		pluginOptions: { canAdministrate, collection: 'users', ...options },
		req: { user } as unknown as PayloadRequest,
	})

beforeEach(() => {
	canAdministrate.mockReset().mockReturnValue(true)
	jest.mocked(getRequiredStep).mockReset().mockReturnValue(undefined)
})

describe('isAdministrator', () => {
	test('asks canAdministrate about the logged-in user', async () => {
		await expect(ask()).resolves.toBe(true)
		expect(canAdministrate).toHaveBeenCalledWith({ req: { user: admin }, user: admin })
	})

	test.each([
		['an anonymous request', null],
		['a user of another auth collection', { ...admin, collection: 'customers' }],
	])('refuses %s without asking', async (_, user) => {
		await expect(ask({ user })).resolves.toBe(false)
		expect(canAdministrate).not.toHaveBeenCalled()
	})

	// `disableAccessWrapper` is about the access functions of the collections, not about this.
	test.each([
		['code', false],
		['setup', false],
		['code', true],
		['setup', true],
	] as const)(
		'refuses a session with the %s still required (disableAccessWrapper: %s)',
		async (step, disableAccessWrapper) => {
			jest.mocked(getRequiredStep).mockReturnValue(step)

			await expect(ask({ options: { disableAccessWrapper } })).resolves.toBe(false)
			expect(canAdministrate).not.toHaveBeenCalled()
		},
	)

	test('refuses everyone without the option', async () => {
		await expect(ask({ options: { canAdministrate: undefined } })).resolves.toBe(false)
	})

	test.each([true, false])('waits for an async function that resolves to %s', async (answer) => {
		canAdministrate.mockResolvedValue(answer)

		await expect(ask()).resolves.toBe(answer)
	})

	// An access function may return a `Where`, which is truthy and would grant everything.
	test.each([[{ role: { equals: 'admin' } }], ['admin'], [1], [undefined], [null]])(
		'does not take %j for a yes',
		async (answer) => {
			canAdministrate.mockReturnValue(answer)

			await expect(ask()).resolves.toBe(false)
		},
	)
})
