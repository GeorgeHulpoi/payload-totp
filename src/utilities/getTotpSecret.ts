import type { Payload, TypedUser } from 'payload'

type Args = {
	collection: string
	payload: Payload
	user: TypedUser
}

/**
 * The secret of an enrolled user, or `undefined` for one who has none or is not found, as when
 * they are still being created.
 *
 * Any other error is thrown: a user whose secret can't be read would otherwise pass for one
 * without TOTP, and be let in with no code.
 */
export async function getTotpSecret({
	collection,
	payload,
	user,
}: Args): Promise<string | undefined> {
	// Payload reads the versions of a user without an ID.
	if (!user?.id) {
		return undefined
	}

	const result = (await payload.findByID({
		id: user.id,
		collection,
		disableErrors: true,
		overrideAccess: true,
		select: {
			totpSecret: true,
		},
		showHiddenFields: true,
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
	} as any)) as { totpSecret?: null | string } | null // TODO: Report this to Payload

	return result?.totpSecret ?? undefined
}
