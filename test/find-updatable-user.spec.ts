import type { PayloadRequest } from 'payload'

import { findUpdatableUser } from '../src/utilities/findUpdatableUser'

const updateAccess = jest.fn()
const find = jest.fn()

const request = (defaultIDType: 'number' | 'text') =>
	({
		payload: {
			collections: { users: { config: { access: { update: updateAccess } } } },
			db: { defaultIDType },
			find,
		},
		user: { id: 'admin-1' },
	}) as unknown as PayloadRequest

const findUser = (id: unknown, idType: 'number' | 'text' = 'text', req = request(idType)) =>
	findUpdatableUser({ id: id as string, collection: 'users', req })

beforeEach(() => {
	updateAccess.mockReset().mockReturnValue(true)
	find.mockReset().mockResolvedValue({ docs: [{ id: 'user-1', hasTotp: true }] })
})

describe('findUpdatableUser', () => {
	// They differ where the database ignores the case of an ID.
	test('returns the ID of the document found, not the one passed in', async () => {
		await expect(findUser('USER-1')).resolves.toEqual({ id: 'user-1', hasTotp: true })
	})

	test('returns only the ID and whether they have TOTP', async () => {
		find.mockResolvedValue({ docs: [{ id: 'user-1', email: 'user@example.com' }] })

		await expect(findUser('user-1')).resolves.toEqual({ id: 'user-1', hasTotp: false })
	})

	test('returns nothing for a user who is not found', async () => {
		find.mockResolvedValue({ docs: [] })

		await expect(findUser('user-1')).resolves.toBeUndefined()
	})

	test("asks the collection's update access about that user", async () => {
		const req = request('text')

		await findUser('user-1', 'text', req)

		expect(updateAccess).toHaveBeenCalledWith(expect.objectContaining({ id: 'user-1', req }))
	})

	test('does not look the user up when that refuses', async () => {
		updateAccess.mockReturnValue(false)

		await expect(findUser('user-1')).resolves.toBeUndefined()
		expect(find).not.toHaveBeenCalled()
	})

	test('looks the user up within the query that returns', async () => {
		const tenant = { tenant: { equals: 'a' } }
		updateAccess.mockReturnValue(tenant)

		await findUser('user-1')

		expect(find).toHaveBeenCalledWith(
			expect.objectContaining({
				collection: 'users',
				// `hasTotp` is hidden from others, and the access is in the query already.
				overrideAccess: true,
				where: { and: [{ id: { equals: 'user-1' } }, tenant] },
			}),
		)
	})

	test('does not look anyone up without an ID', async () => {
		await expect(findUser(undefined)).resolves.toBeUndefined()
		expect(find).not.toHaveBeenCalled()
	})

	describe('where IDs are numbers', () => {
		test('looks the ID from the URL up as a number', async () => {
			await findUser('2', 'number')

			expect(find).toHaveBeenCalledWith(
				expect.objectContaining({ where: { and: [{ id: { equals: 2 } }] } }),
			)
		})

		// A numeric column would fail the query on it.
		test.each(['abc', '2abc'])('does not look %j up', async (id) => {
			await expect(findUser(id, 'number')).resolves.toBeUndefined()
			expect(find).not.toHaveBeenCalled()
		})
	})
})
