import { type APIResponse, expect } from '@playwright/test'

import type { App } from './app'
import { test, useApp } from './fixtures'

type Operation = 'create' | 'delete' | 'read' | 'update'
type Access = Record<'authors' | 'posts' | 'settings', Operation[]>
type Documents = { authorId: string; postId: string }

/** `posts` and `settings` are publicly readable: their `read` opts out of the wrapper. */
const PUBLIC_ONLY: Access = {
	authors: [],
	posts: ['read'],
	settings: ['read'],
}

const EVERYTHING: Access = {
	authors: ['read', 'create', 'update', 'delete'],
	posts: ['create', 'read', 'update', 'delete'],
	settings: ['read', 'update'],
}

/** Creates the author and the post the tests update and delete. */
async function createDocuments(app: App): Promise<Documents> {
	const author = await app.request.post('/api/authors', {
		data: { firstname: 'George', lastname: 'Orwell' },
	})
	const post = await app.request.post('/api/posts', {
		data: { title: 'A song of ice and fire', content: 'A story about dragons and kings' },
	})

	return {
		authorId: (await author.json()).doc.id,
		postId: (await post.json()).doc.id,
	}
}

/** Tries every operation and expects those in `allowed` to succeed and the others to get a 403. */
function testAccess(app: App, documents: () => Documents, allowed: Access) {
	const author = { firstname: 'Ferdinand', lastname: 'de Saussure' }
	const post = { title: 'Post title', content: 'Post content' }
	const settings = { darkMode: false, maintenance: false }

	const requests: Record<keyof Access, Partial<Record<Operation, () => Promise<APIResponse>>>> = {
		authors: {
			read: () => app.request.get('/api/authors'),
			create: () => app.request.post('/api/authors', { data: author }),
			update: () =>
				app.request.patch(`/api/authors/${documents().authorId}`, { data: author }),
			delete: () => app.request.delete(`/api/authors/${documents().authorId}`),
		},
		posts: {
			create: () => app.request.post('/api/posts', { data: post }),
			read: () => app.request.get('/api/posts'),
			update: () => app.request.patch(`/api/posts/${documents().postId}`, { data: post }),
			delete: () => app.request.delete(`/api/posts/${documents().postId}`),
		},
		settings: {
			read: () => app.request.get('/api/globals/settings'),
			update: () => app.request.post('/api/globals/settings', { data: settings }),
		},
	}

	for (const resource of ['authors', 'posts', 'settings'] as const) {
		test.describe(resource, () => {
			for (const [operation, send] of Object.entries(requests[resource])) {
				if (allowed[resource].includes(operation as Operation)) {
					test(`should allow ${operation}`, async () => {
						expect((await send()).status()).toBe(operation === 'create' ? 201 : 200)
					})
				} else {
					test(`should forbid ${operation}`, async () => {
						expect((await send()).status()).toBe(403)
					})
				}
			}
		})
	}
}

test.describe('access', () => {
	test.describe('default', () => {
		const app = useApp({ forceSetup: true })
		let documents: Documents
		let totpSecret: string

		test.beforeAll(async () => {
			await app.signUp()
			totpSecret = await app.setupTotp()
			documents = await createDocuments(app)
			await app.logout()
		})

		test.describe('guest', () => {
			testAccess(app, () => documents, PUBLIC_ONLY)
		})

		test.describe('logged in (without TOTP)', () => {
			test.beforeAll(async () => {
				await app.login()
			})

			testAccess(app, () => documents, PUBLIC_ONLY)
		})

		test.describe('logged in (with TOTP)', () => {
			test.beforeAll(async () => {
				await app.promptTotp(totpSecret)
			})

			testAccess(app, () => documents, EVERYTHING)
		})
	})

	test.describe('disableAccessWrapper global', () => {
		const app = useApp({ disableAccessWrapper: true, forceSetup: true })
		let documents: Documents

		test.beforeAll(async () => {
			await app.signUp()
			await app.setupTotp()
			documents = await createDocuments(app)
			await app.logout()
		})

		test.describe('guest', () => {
			testAccess(app, () => documents, PUBLIC_ONLY)
		})

		test.describe('logged in (without TOTP)', () => {
			test.beforeAll(async () => {
				await app.login()
			})

			testAccess(app, () => documents, EVERYTHING)
		})
	})
})
