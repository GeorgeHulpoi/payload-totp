import type { CollectionSlug, PayloadRequest } from 'payload'

import { combineQueries, executeAccess, isValidID, parseDocumentID } from 'payload'

type Args = {
	collection: CollectionSlug
	id: number | string
	req: PayloadRequest
}

type UpdatableUser = {
	hasTotp: boolean
	id: number | string
}

/**
 * Finds a user by ID, if the collection's own `update` access lets the request update them.
 * An unknown user and one out of reach are both `undefined`, so a caller can't tell them apart.
 *
 * Use the returned `id` from here on, not the one passed in: databases match some IDs
 * case-insensitively, so the two may differ for the same user.
 */
export async function findUpdatableUser({
	id: rawID,
	collection: slug,
	req,
}: Args): Promise<undefined | UpdatableUser> {
	const { payload } = req
	const collection = payload.collections[slug]
	const id = parseDocumentID({ id: rawID, collectionSlug: slug, payload })

	if (!id) {
		return undefined
	}

	// Text would reach a numeric column and fail the query.
	const idType = collection.customIDType ?? payload.db.defaultIDType

	if (idType === 'number' && !isValidID(id, idType)) {
		return undefined
	}

	const access = await executeAccess(
		{ id, disableErrors: true, req },
		collection.config.access.update,
	)

	if (!access) {
		return undefined
	}

	// The access result is already part of the query, and `hasTotp` is hidden from others.
	const { docs } = await payload.find({
		collection: slug,
		depth: 0,
		limit: 1,
		overrideAccess: true,
		pagination: false,
		req,
		where: combineQueries({ id: { equals: id } }, access),
	})
	// Through `unknown`: the document is typed after the app's collections, which the plugin
	// cannot know.
	const user = docs[0] as unknown as undefined | UpdatableUser

	return user && { id: user.id, hasTotp: Boolean(user.hasTotp) }
}
