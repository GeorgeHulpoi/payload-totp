import { spawn } from 'child_process'
import { randomUUID } from 'crypto'
import { once } from 'events'
import getPort from 'get-port'
import type { MongoMemoryServer } from 'mongodb-memory-server'
import { createRequire } from 'module'
import path from 'path'
import { setTimeout as sleep } from 'timers/promises'
import { fileURLToPath } from 'url'

/** The dev app's options. They reach `dev/payload.config.ts` as environment variables. */
export interface ServerOptions {
	/** Email of the user whom `canAdministrate` accepts. Left out, the option is not set. */
	administrator?: string
	adminRoute?: string
	apiRoute?: string
	autoRefresh?: boolean
	disableAccessWrapper?: boolean
	disabled?: boolean
	forceSetup?: boolean
	forceWhiteBackgroundOnQrCode?: boolean
	/** Serve the app on 127.0.0.1 and set Payload's `serverURL` to that address. */
	serverURL?: boolean
	/** In seconds. */
	tokenExpiration?: number
}

export interface Server {
	baseURL: string
	stop: () => Promise<void>
	waitUntilReady: () => Promise<void>
}

/** Well within the 30 seconds Playwright gives the hook that waits for it. */
const START_TIMEOUT = 10_000

// `dev/payload.config.ts` reads PAYLOAD_SECRET, falling back to its own default.
// `dev/.env` is gitignored, so a developer's local value is absent on CI and the
// two runs would disagree. Pinning it here makes the secret the same everywhere,
// which specs that sign their own cookies depend on.
export const PAYLOAD_SECRET = 'e2e-payload-secret'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const NEXT_BIN = createRequire(import.meta.url).resolve('next/dist/bin/next')

const flag = (enabled?: boolean) => (enabled ? '1' : undefined)

/**
 * Starts the production build of the dev app, on a port and a database of its own.
 *
 * It returns before the server is ready, so that the caller can stop it if it never is.
 */
export async function startServer(
	mongod: MongoMemoryServer,
	options: ServerOptions,
): Promise<Server> {
	const { adminRoute = '/admin', apiRoute = '/api', tokenExpiration } = options
	const port = await getPort()
	const baseURL = `http://${options.serverURL ? '127.0.0.1' : 'localhost'}:${port}`

	const server = spawn(process.execPath, [NEXT_BIN, 'start', './dev'], {
		cwd: ROOT,
		env: {
			...process.env,
			ADMIN_ROUTE: adminRoute,
			// Empty rather than unset: Next would then read a developer's own from `dev/.env`.
			ADMINISTRATOR: options.administrator ?? '',
			API_ROUTE: apiRoute,
			AUTO_REFRESH: flag(options.autoRefresh),
			DATABASE_URI: mongod.getUri(`payload-totp-${randomUUID()}`),
			DISABLE_ACCESS_WRAPPER: flag(options.disableAccessWrapper),
			DISABLED: flag(options.disabled),
			FORCE_SETUP: flag(options.forceSetup),
			FORCE_WHITE_BACKGROUND_ON_QR_CODE: flag(options.forceWhiteBackgroundOnQrCode),
			NODE_ENV: 'production',
			PAYLOAD_SECRET,
			PORT: port.toString(),
			// Payload appends `serverURL` to `config.csrf`, and since 3.80
			// a non-empty csrf allowlist makes cookie auth reject any request
			// that sends neither `Origin` nor a same-origin `Sec-Fetch-Site`.
			// Playwright's `page.request` is a Node HTTP client that sends
			// neither, so leaving `serverURL` unset keeps Payload's default
			// posture and lets the specs authenticate over cookies. Specs that
			// need an explicit serverURL still set it, and make no API calls.
			SERVER_URL: options.serverURL ? baseURL : undefined,
			TOKEN_EXPIRATION: tokenExpiration?.toString(),
		},
		stdio: ['ignore', 'pipe', 'inherit'],
	})

	const isRunning = () => server.exitCode === null && server.signalCode === null

	// An answer on the port is not enough: if another process took it first, that one answers
	// and the tests would run against it. Next logs this only once it holds the port itself.
	let listening = false
	server.stdout.on('data', (chunk: Buffer) => {
		listening ||= chunk.includes('Ready in')
	})
	server.stdout.pipe(process.stdout)

	return {
		baseURL,
		stop: async () => {
			if (isRunning()) {
				// Not SIGTERM: Next would first wait for open requests, which may be stuck.
				server.kill('SIGKILL')
				await once(server, 'exit')
			}
		},
		waitUntilReady: async () => {
			const timeout = AbortSignal.timeout(START_TIMEOUT)

			while (!timeout.aborted) {
				if (!isRunning()) {
					throw new Error(
						`The server exited before it was ready (code ${server.exitCode})`,
					)
				}

				if (listening && (await isOk(`${baseURL}${adminRoute}`, timeout))) {
					return
				}

				await sleep(50)
			}

			throw new Error('Server timeout')
		},
	}
}

const isOk = (url: string, signal: AbortSignal) =>
	fetch(url, { signal }).then(
		(res) => res.ok,
		() => false,
	)
