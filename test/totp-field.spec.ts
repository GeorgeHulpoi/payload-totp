/**
 * The "Authenticator app" field on the edit view. On someone else's document it is only there
 * for administrators, and its Remove button only where the endpoint would accept the removal.
 */

import type { ComponentProps } from 'react'

import { renderToStaticMarkup } from 'react-dom/server'

const removeFromUser = jest.fn()

// The actions are covered by the e2e specs; here it only matters which of them is rendered.
jest.mock('../src/components/Field/Remove', () => ({
	__esModule: true,
	default: () => '[remove own]',
}))
jest.mock('../src/components/Field/Setup', () => ({
	__esModule: true,
	default: () => '[setup]',
}))
jest.mock('../src/components/Field/RemoveFromUser', () => ({
	__esModule: true,
	default: (props: unknown) => {
		removeFromUser(props)

		return '[remove from user]'
	},
}))

jest.mock('../src/utilities/findUpdatableUser', () => ({ findUpdatableUser: jest.fn() }))
jest.mock('../src/utilities/getTotpSecret', () => ({ getTotpSecret: jest.fn() }))
jest.mock('../src/utilities/isAdministrator', () => ({ isAdministrator: jest.fn() }))

import type { PayloadTOTPConfig } from '../src/types'

import { TOTPField } from '../src/components/Field/index'
import { findUpdatableUser } from '../src/utilities/findUpdatableUser'
import { getTotpSecret } from '../src/utilities/getTotpSecret'
import { isAdministrator } from '../src/utilities/isAdministrator'

const BADGE = 'totpPlugin:configured'

const admin = { id: 'admin-1', _strategy: 'totp', collection: 'users', hasTotp: true }

type Options = {
	data?: Record<string, unknown>
	pluginOptions?: Partial<PayloadTOTPConfig>
	user?: null | Record<string, unknown>
}

/** Renders the field as `user` sees it on the document `data`. */
async function render({
	data = { id: 'user-1', email: 'user@example.com' },
	pluginOptions,
	user = admin,
}: Options = {}) {
	const payload = {
		config: { routes: { admin: '/admin', api: '/api' }, serverURL: 'https://cms.example.com' },
	}
	const t = (key: string, vars?: { user: string }) => (vars ? `${key} for ${vars.user}` : key)

	const field = await TOTPField({
		data,
		i18n: { t },
		payload,
		pluginOptions: { canAdministrate: () => true, collection: 'users', ...pluginOptions },
		req: { payload, url: 'https://cms.example.com/admin', user },
		user,
	} as unknown as ComponentProps<typeof TOTPField>)

	return renderToStaticMarkup(field)
}

/** An administrator, and a user who has TOTP and whom they may update. */
beforeEach(() => {
	jest.mocked(isAdministrator).mockReset().mockResolvedValue(true)
	jest.mocked(findUpdatableUser).mockReset().mockResolvedValue({ id: 'user-1', hasTotp: true })
	jest.mocked(getTotpSecret).mockReset().mockResolvedValue('SECRET')
	removeFromUser.mockReset()
})

describe("on another user's document", () => {
	test('an administrator sees that they have TOTP, and can remove it', async () => {
		const html = await render()

		expect(html).toContain(BADGE)
		expect(html).toContain('[remove from user]')
		expect(html).not.toContain('[remove own]')
		expect(html).not.toContain('[setup]')
	})

	test('an administrator can remove it with forceSetup too', async () => {
		await expect(render({ pluginOptions: { forceSetup: true } })).resolves.toContain(
			'[remove from user]',
		)
	})

	test('an administrator who may not update them sees it without the button', async () => {
		jest.mocked(findUpdatableUser).mockResolvedValue(undefined)

		const html = await render()

		expect(html).toContain(BADGE)
		expect(html).not.toContain('[remove from user]')
	})

	test('there is nothing to remove, or to set up for them, without TOTP', async () => {
		jest.mocked(getTotpSecret).mockResolvedValue(undefined)

		const html = await render()

		expect(html).toContain('totpPlugin:authApp')
		expect(html).not.toContain(BADGE)
		expect(html).not.toContain('[')
	})

	test('others do not see the field', async () => {
		jest.mocked(isAdministrator).mockResolvedValue(false)

		await expect(render()).resolves.toBe('')
	})

	test.each([
		[
			'email',
			{ id: 'user-1', email: 'user@example.com', username: 'user' },
			'user@example.com',
		],
		['username', { id: 'user-1', username: 'user' }, 'user'],
		['ID', { id: 'user-1' }, 'user-1'],
	])('the dialog names them by their %s', async (_, data, name) => {
		await render({ data })

		expect(removeFromUser).toHaveBeenCalledWith(
			expect.objectContaining({
				description: `totpPlugin:removeFromUser:description for ${name}`,
				userID: 'user-1',
			}),
		)
	})

	// `pluginOptions` holds a function now, and React refuses to pass one to a client component.
	test('the button gets plain strings only', async () => {
		await render()

		for (const value of Object.values(removeFromUser.mock.calls[0][0])) {
			expect(typeof value).toBe('string')
		}
	})
})

describe('on the create view', () => {
	test('there is no field, not even for administrators', async () => {
		await expect(render({ data: {} })).resolves.toBe('')
		expect(isAdministrator).not.toHaveBeenCalled()
	})
})

describe('on their own document', () => {
	const own = { data: { id: admin.id } }

	test('an administrator gets the dialog that asks for a code, like everyone', async () => {
		const html = await render(own)

		expect(html).toContain(BADGE)
		expect(html).toContain('[remove own]')
		expect(html).not.toContain('[remove from user]')
		expect(isAdministrator).not.toHaveBeenCalled()
	})

	test('an administrator cannot remove it with forceSetup', async () => {
		const html = await render({ ...own, pluginOptions: { forceSetup: true } })

		expect(html).toContain(BADGE)
		expect(html).not.toContain('[')
	})

	test('a user without TOTP can set it up', async () => {
		const html = await render({
			...own,
			user: { ...admin, _strategy: 'local-jwt', hasTotp: false },
		})

		expect(html).not.toContain(BADGE)
		expect(html).toContain('[setup]')
	})
})
