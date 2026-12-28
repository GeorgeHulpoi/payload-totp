import type { Config } from 'payload'

jest.mock('../src/utilities/isAdministrator', () => ({ isAdministrator: jest.fn() }))

import { payloadTotp } from '../src/index'
import { isAdministrator } from '../src/utilities/isAdministrator'

const { collections } = payloadTotp({ collection: 'users' })({
	collections: [{ slug: 'users', auth: true, fields: [] }],
} as unknown as Config) as Config
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const hasTotp = (collections![0].fields as any[]).find((field) => field.name === 'hasTotp')

const canRead = async (user: null | { id: string }, data?: { id: string }) =>
	Boolean(await hasTotp.access.read({ data, req: { user } }))

beforeEach(() => {
	jest.mocked(isAdministrator).mockReset().mockResolvedValue(false)
})

describe('read access of hasTotp', () => {
	// `canAdministrate` runs for every user document read, so not for this one.
	test('is given on their own document without checking for an administrator', async () => {
		await expect(canRead({ id: 'user-1' }, { id: 'user-1' })).resolves.toBe(true)
		expect(isAdministrator).not.toHaveBeenCalled()
	})

	test.each([true, false])('on other documents, follows isAdministrator (%s)', async (answer) => {
		jest.mocked(isAdministrator).mockResolvedValue(answer)

		await expect(canRead({ id: 'user-1' }, { id: 'user-2' })).resolves.toBe(answer)
	})

	test('is refused to an anonymous request', async () => {
		await expect(canRead(null, { id: 'user-1' })).resolves.toBe(false)
	})
})
