/* eslint-disable no-restricted-exports */

'use client'

import { ConfirmationModal, toast } from '@payloadcms/ui'

import type { IResponse } from '../../api/remove.js'

import RemoveButton from './RemoveButton.js'

type Args = {
	apiRoute: string
	description: string
	errorMessage: string
	label: string
	serverURL: string
	title: string
	userID: number | string
}

export default function RemoveFromUser({
	apiRoute,
	description,
	errorMessage,
	label,
	serverURL,
	title,
	userID,
}: Args) {
	// Not `remove-totp`, the dialog for your own TOTP: both are on the page when a user is
	// opened in a drawer over your account.
	const modalSlug = `remove-totp-${userID}`

	const onConfirm = async () => {
		try {
			const res = await fetch(
				`${serverURL}${apiRoute}/remove-totp/${encodeURIComponent(userID)}`,
				{
					credentials: 'include',
					method: 'post',
				},
			)
			const data = (await res.json()) as Partial<IResponse>

			if (data.ok) {
				// The field is only rendered on the server, and the user has changed under the form.
				location.reload()
			} else {
				// Payload's own errors have no `message`.
				toast.error(data.message || errorMessage)
			}
		} catch (err) {
			// eslint-disable-next-line no-console
			console.error(err)
			toast.error(errorMessage)
		}
	}

	return (
		<>
			<RemoveButton modalSlug={modalSlug}>{label}</RemoveButton>
			<ConfirmationModal
				body={description}
				confirmLabel={label}
				heading={title}
				modalSlug={modalSlug}
				onConfirm={onConfirm}
			/>
		</>
	)
}
