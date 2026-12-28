import {
	type APIRequestContext,
	type Browser,
	type BrowserContext,
	expect,
	type Page,
	type Request,
	request,
} from '@playwright/test'

import { ADMIN, DASHBOARD_URL, SETUP_URL, VERIFY_URL } from './helpers/constants'
import { generateCode, typeCode } from './helpers/totp'
import type { Server, ServerOptions } from './server'

type ExpectedURL = RegExp | string

/**
 * A running dev app and the browser page on it, with the steps the specs share.
 *
 * Paths are relative to the server: `app.page.goto('/admin')`, `app.request.get('/api/users')`.
 */
export class App {
	context!: BrowserContext
	page!: Page

	private readonly adminRoute: string
	private server?: Server
	private readonly sessions: APIRequestContext[] = []

	constructor(private readonly options: ServerOptions) {
		this.adminRoute = options.adminRoute ?? '/admin'
	}

	get baseURL() {
		return this.server!.baseURL
	}

	/** Sends API requests with the page's cookies. */
	get request() {
		return this.page.request
	}

	get setupLink() {
		return this.page.getByRole('link', { name: 'Setup' })
	}

	get removeButton() {
		return this.page.getByRole('button', { name: 'Remove' })
	}

	get removeDialog() {
		return this.page.locator('dialog#remove-totp')
	}

	/** The dialog that removes the TOTP of another user, whose ID ends the dialog's. */
	get removeFromUserDialog() {
		return this.page.locator('dialog[id^="remove-totp-"]')
	}

	/** The plugin's field on the account page, and on other users for administrators. */
	get totpField() {
		return this.page.locator('css=#totp-ui-field')
	}

	/** The first of the six inputs on the setup and verify views; typing moves to the next. */
	get codeInput() {
		return this.page.locator('css=input:first-child[type="text"]')
	}

	/** The same input, in the dialog that removes TOTP. */
	get removeCodeInput() {
		return this.page.locator('css=dialog#remove-totp input:first-child[type="text"]')
	}

	async start(browser: Browser, server: Server) {
		// Kept before it is ready, so that `stop` ends it even if it never is.
		this.server = server
		await server.waitUntilReady()

		this.context = await browser.newContext({ baseURL: server.baseURL })
		this.page = await this.context.newPage()
	}

	async stop() {
		await Promise.all(this.sessions.map((session) => session.dispose()))
		await this.context?.close()
		await this.server?.stop()
	}

	/** Another client of the API, with cookies of its own, for a user beside the page's. */
	async newSession() {
		const session = await request.newContext({ baseURL: this.baseURL })
		this.sessions.push(session)

		return session
	}

	/** Submits the form and leaves it to the caller to check where that leads. */
	async createFirstUser() {
		await this.page.goto(`${this.adminRoute}/create-first-user`)
		await this.waitForForm()
		await this.page.getByLabel('Email').pressSequentially(ADMIN.email)
		await this.page.getByLabel('New Password').pressSequentially(ADMIN.password)
		// Payload checks the confirmation a moment after the last key, and until then refuses
		// to submit. Once it has, it syncs the form with the server.
		await Promise.all([
			this.page.waitForResponse((res) => hasConfirmedPassword(res.request())),
			this.page.getByLabel('Confirm Password').pressSequentially(ADMIN.password),
		])
		await this.page.getByRole('button', { name: 'Create' }).click()
	}

	/** Creates the first user, who lands on the setup view with `forceSetup`. */
	async signUp() {
		await this.createFirstUser()
		await this.page.waitForURL(this.options.forceSetup ? SETUP_URL : DASHBOARD_URL)
	}

	/** Logs in with the password, which leaves a user who has TOTP on the verify view. */
	async login({
		expectedURL = VERIFY_URL,
		user = ADMIN,
	}: { expectedURL?: ExpectedURL; user?: typeof ADMIN } = {}) {
		await this.page.goto(`${this.adminRoute}/login`)
		await this.waitForForm()
		await this.page.getByLabel('Email').pressSequentially(user.email)
		await this.page.getByLabel('Password').pressSequentially(user.password)
		await this.page.getByRole('button', { name: 'Login' }).click()
		await this.page.waitForURL(expectedURL)
	}

	async logout() {
		await this.page.getByRole('button', { name: 'Open Menu' }).click()
		await this.page.getByRole('link', { name: 'Log out' }).click()
		await this.page.waitForURL(`${this.adminRoute}/login`)
	}

	/** Sets TOTP up for the logged-in user and returns the secret. */
	async setupTotp({
		// The setup view only sends the user back inside the admin route.
		back = this.adminRoute,
		expectedURL = back,
	}: { back?: string; expectedURL?: ExpectedURL } = {}) {
		await this.page.goto(`${this.adminRoute}/setup-totp?back=${encodeURIComponent(back)}`)
		const totpSecret = await this.enterSetupCode()
		await this.page.waitForURL(expectedURL)

		return totpSecret
	}

	/** Reads the secret off the setup view it is on and types the code it generates. */
	async enterSetupCode() {
		const showSecret = this.page.getByRole('button', { name: 'Add code manually' })
		const secret = this.page.getByRole('code')

		// A click does nothing until the page is hydrated. The secret replaces the button.
		await expect(async () => {
			if (!(await secret.isVisible())) {
				await showSecret.click({ timeout: 1000 })
			}

			await expect(secret).toBeVisible({ timeout: 250 })
		}).toPass({ timeout: 15_000 })

		const rawSecret = await secret.textContent()
		const totpSecret = rawSecret?.replace(/\s/g, '') ?? ''
		await typeCode(this.codeInput, generateCode(totpSecret))

		return totpSecret
	}

	/** Types a correct code on the verify view. */
	async promptTotp(
		totpSecret: string,
		{ expectedURL = this.adminRoute }: { expectedURL?: ExpectedURL } = {},
	) {
		await typeCode(this.codeInput, generateCode(totpSecret))
		await this.page.waitForURL(expectedURL)
	}

	/** Opens the edit view of a user. */
	async openUser(id: string) {
		await this.page.goto(`${this.adminRoute}/collections/users/${id}`)
		await this.waitForForm()
	}

	async totpCookie() {
		const cookies = await this.context.cookies()

		return cookies.find((cookie) => cookie.name === 'payload-totp')
	}

	/** Payload's forms lose what is typed before they are ready, and say when they are. */
	async waitForForm() {
		await this.page.locator('form[data-form-ready="true"]').waitFor()
	}
}

/** Whether this is the form sending its state, with the confirmation found valid. */
const hasConfirmedPassword = (request: Request) =>
	request.method() === 'POST' &&
	request.url().endsWith('/create-first-user') &&
	request.postDataJSON()?.[0]?.args?.formState?.['confirm-password']?.valid === true
