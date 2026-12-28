import type { CollectionSlug, Payload, PayloadRequest, TypedUser } from 'payload'

type Args = {
	collection: CollectionSlug
	payload: Payload
	/**
	 * The request to read within. Pass it from a hook that runs inside an operation's
	 * transaction, so the read joins that transaction instead of taking a second pool
	 * connection: without it, a burst of logins or refreshes deadlocks the pool, each request
	 * holding its own connection while waiting for another. Leave it out elsewhere.
	 */
	req?: PayloadRequest
	user: TypedUser
}

/**
 * The secret of an enrolled user, or `undefined` for one who has none or is not found, as when
 * they are still being created.
 *
 * Read straight through the adapter, the way `codeAttempts` does, rather than `payload.findByID`:
 * `findByID` rolls the caller's transaction back on any error, and on a real database error
 * Payload's login and reset-password then write the user they read earlier straight to the
 * pool. `totpSecret` has no field hooks, so going around the operation layer changes nothing.
 *
 * A failed read is thrown, not swallowed: a user whose secret can't be read would otherwise
 * pass for one without TOTP (`hasTotp` is computed from it) and, without `forceSetup`, be let
 * in with no code. See GHSA-9qjh-q92h-hw4c.
 */
export async function getTotpSecret({
	collection,
	payload,
	req,
	user,
}: Args): Promise<string | undefined> {
	// Payload reads the versions of a user without an ID.
	if (!user?.id) {
		return undefined
	}

	const result = await payload.db.findOne<{ id: number | string; totpSecret?: null | string }>({
		collection,
		select: {
			totpSecret: true,
		},
		where: {
			id: {
				equals: user.id,
			},
		},
		...(req ? { req } : {}),
	})

	return result?.totpSecret ?? undefined
}
