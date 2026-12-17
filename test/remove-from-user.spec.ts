/**
 * `POST /remove-totp/:id` removes someone else's second factor without a code, so nothing may be
 * written before every check has passed, and no refusal may tell whether the user exists.
 */

import type { PayloadRequest } from 'payload'

jest.mock('../src/utilities/codeAttempts', () => ({ resetCodeAttempts: jest.fn() }))
jest.mock('../src/utilities/findUpdatableUser', () => ({ findUpdatableUser: jest.fn() }))
jest.mock('../src/utilities/isAdministrator', () => ({ isAdministrator: jest.fn() }))

import { removeFromUserHandler } from '../src/api/removeFromUser'
import { resetCodeAttempts } from '../src/utilities/codeAttempts'
import { findUpdatableUser } from '../src/utilities/findUpdatableUser'
import { isAdministrator } from '../src/utilities/isAdministrator'

const REFUSED = { message: 'error:notAllowedToPerformAction', ok: false }

const admin = { id: 'admin-1', collection: 'users' }
const payload = { db: { updateOne: jest.fn() }, update: jest.fn() }

const request = (id: string, user: null | object = admin) =>
	({
		payload,
		routeParams: { id },
		t: (key: string) => key,
		user,
	}) as unknown as PayloadRequest

const remove = async (req: PayloadRequest, options: { forceSetup?: boolean } = {}) =>
	(await removeFromUserHandler({ collection: 'users', ...options })(req)).json()

const expectNothingWritten = () => {
	expect(payload.db.updateOne).not.toHaveBeenCalled()
	expect(resetCodeAttempts).not.toHaveBeenCalled()
}

/** An administrator, and a user who has TOTP and whom they may update. */
beforeEach(() => {
	payload.db.updateOne.mockReset()
	payload.update.mockReset()
	jest.mocked(resetCodeAttempts).mockReset()
	jest.mocked(isAdministrator).mockReset().mockResolvedValue(true)
	jest.mocked(findUpdatableUser).mockReset().mockResolvedValue({ id: 'user-1', hasTotp: true })
})

describe('removeFromUserHandler', () => {
	test.each([false, true])('removes the secret (forceSetup: %s)', async (forceSetup) => {
		const req = request('user-1')

		expect(await remove(req, { forceSetup })).toEqual({ ok: true })
		expect(payload.db.updateOne).toHaveBeenCalledTimes(1)
		expect(payload.db.updateOne).toHaveBeenCalledWith({
			id: 'user-1',
			collection: 'users',
			data: { totpSecret: null },
			req,
			returning: false,
		})
	})

	// `payload.update` validates the whole user, so a field that became required after they were
	// created would keep them locked out.
	test('removes the secret of a user whose other fields are not valid', async () => {
		payload.update.mockRejectedValue(new Error('The following field is invalid: Department'))

		expect(await remove(request('user-1'))).toEqual({ ok: true })
	})

	test('clears the count of wrong codes', async () => {
		await remove(request('user-1'))

		expect(resetCodeAttempts).toHaveBeenCalledWith(payload, 'user-1')
	})

	// So that a call that failed between the two writes can be repeated.
	test('only clears the count of a user without TOTP', async () => {
		jest.mocked(findUpdatableUser).mockResolvedValue({ id: 'user-1', hasTotp: false })

		expect(await remove(request('user-1'))).toEqual({ ok: true })
		expect(payload.db.updateOne).not.toHaveBeenCalled()
		expect(resetCodeAttempts).toHaveBeenCalledWith(payload, 'user-1')
	})

	test.each([
		['an anonymous request', null],
		['a user of another auth collection', { ...admin, collection: 'customers' }],
	])('refuses %s', async (_, user) => {
		expect(await remove(request('user-1', user))).toEqual({
			message: 'error:unauthorized',
			ok: false,
		})
		expectNothingWritten()
	})

	test('refuses a user who is not an administrator, before looking anyone up', async () => {
		jest.mocked(isAdministrator).mockResolvedValue(false)

		expect(await remove(request('user-1'))).toEqual(REFUSED)
		expect(findUpdatableUser).not.toHaveBeenCalled()
		expectNothingWritten()
	})

	test('refuses when there is no user they may update', async () => {
		jest.mocked(findUpdatableUser).mockResolvedValue(undefined)

		expect(await remove(request('user-1'))).toEqual(REFUSED)
		expectNothingWritten()
	})

	// The database may find the same user by an ID in another case. Comparing the one in the
	// URL would let it through, and their own TOTP would be gone without a code.
	test.each(['admin-1', 'ADMIN-1'])('refuses their own TOTP, asked for as %s', async (id) => {
		jest.mocked(findUpdatableUser).mockResolvedValue({ id: 'admin-1', hasTotp: true })

		expect(await remove(request(id))).toEqual(REFUSED)
		expectNothingWritten()
	})
})
