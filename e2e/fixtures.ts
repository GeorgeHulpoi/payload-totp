import { test as base } from '@playwright/test'
import { MongoMemoryServer } from 'mongodb-memory-server'

import { App } from './app'
import { type ServerOptions, startServer } from './server'

export const test = base.extend<object, { mongod: MongoMemoryServer }>({
	// One MongoDB process per worker; each server gets a database of its own in it.
	mongod: [
		async ({}, use) => {
			const mongod = await MongoMemoryServer.create()
			await use(mongod)
			await mongod.stop()
		},
		{ scope: 'worker' },
	],
})

type UseAppOptions = {
	/**
	 * `serial`: each test continues from where the one before it left off, so a failure skips
	 * the rest. `default`: the tests don't depend on one another; a failure restarts the
	 * worker, and the next test gets a fresh server.
	 *
	 * There is no `parallel`: the tests share one page, and Playwright would start the server
	 * again for every nested group.
	 */
	mode?: 'default' | 'serial'
}

/**
 * Gives a describe its own server, database and browser context, shared by all its tests.
 *
 * The app only starts in `beforeAll`, so use `app.page` and the rest inside hooks and tests;
 * don't destructure them in the describe body.
 */
export function useApp(options: ServerOptions = {}, { mode = 'serial' }: UseAppOptions = {}) {
	const app = new App(options)

	test.describe.configure({ mode })

	test.beforeAll(async ({ browser, mongod }) => {
		await app.start(browser, await startServer(mongod, options))
	})

	test.afterAll(async () => {
		await app.stop()
	})

	return app
}
