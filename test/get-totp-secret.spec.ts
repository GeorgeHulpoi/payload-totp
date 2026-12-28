/**
 * A user whose secret can't be read must not pass for one without TOTP: `hasTotp` is computed
 * from it, and without `forceSetup` a user who has none is let in with no code. The read also
 * has to join the caller's transaction when one is given, or a burst of logins or refreshes
 * deadlocks the pool by taking a second connection per request. See GHSA-9qjh-q92h-hw4c.
 */

import type { Payload, PayloadRequest } from 'payload'

import { getTotpSecret } from '../src/utilities/getTotpSecret'

type FindOneArgs = {
	collection: string
	req?: unknown
	select?: unknown
	where: { id: { equals: unknown } }
}

/** Payload's adapter `findOne` over a collection that holds `docs`, keyed by ID. */
function buildPayload(docs: Record<string, { totpSecret?: null | string }>) {
	const findOne = jest.fn(async ({ where }: FindOneArgs) => {
		const id = String(where.id.equals)
		const doc = docs[id]

		return doc ? { id, ...doc } : null
	})

	return { findOne, payload: { db: { findOne } } as unknown as Payload }
}

const read = (payload: Payload, user: unknown, req?: PayloadRequest) =>
	getTotpSecret({ collection: 'users', payload, req, user: user as never })

describe('getTotpSecret', () => {
	test.each([
		['the secret of a user who has TOTP', { totpSecret: 'SECRET' }, 'SECRET'],
		['undefined for a removed secret', { totpSecret: null }, undefined],
		['undefined for a user who never had one', {}, undefined],
	])('returns %s', async (_, doc, expected) => {
		const { payload } = buildPayload({ 'user-1': doc })

		await expect(read(payload, { id: 'user-1' })).resolves.toBe(expected)
	})

	// A user being created is read before anyone else can find them; the adapter returns null.
	test('returns undefined for a user who is not found', async () => {
		const { payload } = buildPayload({})

		await expect(read(payload, { id: 'user-1' })).resolves.toBeUndefined()
	})

	// Payload reads the versions of a user without an ID.
	test.each([null, {}])('looks nobody up for %j', async (user) => {
		const { findOne, payload } = buildPayload({})

		await expect(read(payload, user)).resolves.toBeUndefined()
		expect(findOne).not.toHaveBeenCalled()
	})

	test('reads the given user, and selects only the secret', async () => {
		const { findOne, payload } = buildPayload({ 'user-1': { totpSecret: 'SECRET' } })

		await read(payload, { id: 'user-1' })

		expect(findOne).toHaveBeenCalledWith(
			expect.objectContaining({
				collection: 'users',
				select: { totpSecret: true },
				where: { id: { equals: 'user-1' } },
			}),
		)
	})

	// The fix: with a request, the read joins its transaction instead of a second connection.
	test('reads within the request it is given', async () => {
		const { findOne, payload } = buildPayload({ 'user-1': { totpSecret: 'SECRET' } })
		const req = { transactionID: 'tx-1' } as unknown as PayloadRequest

		await read(payload, { id: 'user-1' }, req)

		expect(findOne).toHaveBeenCalledWith(expect.objectContaining({ req }))
	})

	// Without one, it must not invent a `req`: that would still take a second connection where
	// the caller meant to stay off the transaction.
	test('passes no req when none is given', async () => {
		const { findOne, payload } = buildPayload({ 'user-1': { totpSecret: 'SECRET' } })

		await read(payload, { id: 'user-1' })

		expect(findOne.mock.calls[0]![0]).not.toHaveProperty('req')
	})

	test('fails when the secret can not be read', async () => {
		const { findOne, payload } = buildPayload({ 'user-1': { totpSecret: 'SECRET' } })
		findOne.mockRejectedValue(new Error('connection lost'))

		await expect(read(payload, { id: 'user-1' })).rejects.toThrow('connection lost')
	})
})
