/**
 * A user whose secret can't be read must not pass for one without TOTP: `hasTotp` is computed
 * from it, and without `forceSetup` a user who has none is let in with no code.
 */

import type { Payload, TypedUser } from 'payload'

import { NotFound } from 'payload'

import { getTotpSecret } from '../src/utilities/getTotpSecret'

type FindByIDArgs = { disableErrors?: boolean; id: unknown }

/** Payload's `findByID` on a collection that holds `docs`. */
function buildPayload(docs: Record<string, { totpSecret?: null | string }>) {
	const findByID = jest.fn(async ({ id, disableErrors }: FindByIDArgs) => {
		const doc = docs[String(id)]

		if (!doc && !disableErrors) {
			throw new NotFound()
		}

		return doc ?? null
	})

	return { findByID, payload: { findByID } as unknown as Payload }
}

const read = (payload: Payload, user: unknown) =>
	getTotpSecret({ collection: 'users', payload, user: user as TypedUser })

describe('getTotpSecret', () => {
	test.each([
		['the secret of a user who has TOTP', { totpSecret: 'SECRET' }, 'SECRET'],
		['undefined for a removed secret', { totpSecret: null }, undefined],
		['undefined for a user who never had one', {}, undefined],
	])('returns %s', async (_, doc, expected) => {
		const { payload } = buildPayload({ 'user-1': doc })

		await expect(read(payload, { id: 'user-1' })).resolves.toBe(expected)
	})

	// A user being created is read before anyone else can find them.
	test('returns undefined for a user who is not found', async () => {
		const { payload } = buildPayload({})

		await expect(read(payload, { id: 'user-1' })).resolves.toBeUndefined()
	})

	// Payload reads the versions of a user without an ID.
	test.each([null, {}])('looks nobody up for %j', async (user) => {
		const { findByID, payload } = buildPayload({})

		await expect(read(payload, user)).resolves.toBeUndefined()
		expect(findByID).not.toHaveBeenCalled()
	})

	test('fails when the secret can not be read', async () => {
		const { findByID, payload } = buildPayload({ 'user-1': { totpSecret: 'SECRET' } })
		findByID.mockRejectedValue(new Error('connection lost'))

		await expect(read(payload, { id: 'user-1' })).rejects.toThrow('connection lost')
	})
})
