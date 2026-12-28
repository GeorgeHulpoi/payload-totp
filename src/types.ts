import type { TOTP } from 'otpauth'
import type { AuthStrategyResult, CollectionSlug, PayloadRequest, TypedUser } from 'payload'

/**
 * Decides whether `user`, the logged-in user, may manage the TOTP of other users. Only
 * `true` grants it: unlike an access function, it can't return a query.
 */
export type CanAdministrate = (args: {
	req: PayloadRequest
	user: TypedUser
}) => boolean | Promise<boolean>

export type PayloadTOTPConfig = {
	/**
	 * Names who may remove the TOTP of other users. It is only asked for users of `collection`
	 * whose session has no code or setup still required. Left out, nobody can.
	 */
	canAdministrate?: CanAdministrate
	collection: CollectionSlug
	disableAccessWrapper?: boolean
	disabled?: boolean
	forceSetup?: boolean
	forceWhiteBackgroundOnQrCode?: boolean
	totp?: Partial<Pick<TOTP, 'algorithm' | 'digits' | 'issuer' | 'period'>>
}

/**
 * The authenticated user as Payload hands it to a request.
 *
 * Payload sets `_strategy` on that user at runtime but, on 3.x, types it only on what a
 * strategy returns -- not on `TypedUser`/`PayloadRequest['user']`. Borrowing the shape
 * from `AuthStrategyResult` keeps the field name checked against Payload instead of
 * re-declared here, where a misspelling would silently read as `undefined`.
 *
 * Payload 4 exports this same type under this same name and types `req.user` as it, so
 * once the peer dependency moves to 4.x this alias becomes a direct import.
 *
 * `_sid`, the ID of Payload's session, isn't typed by Payload at all. It is missing when the
 * collection has `useSessions: false`, and from users of a strategy that has no sessions.
 */
export type AuthenticatedUser = { _sid?: string } & NonNullable<AuthStrategyResult['user']>

export type UserWithTotp = {
	hasTotp: boolean
} & AuthenticatedUser

export type TotpTokenPayload = {
	/** Names the secret it was issued for, see `getEnrollment`. */
	enrollment: string
	originalStrategy: string
	/** The session the code was entered in, `undefined` for a user without one. */
	sid: string | undefined
	userId: number | string
}
