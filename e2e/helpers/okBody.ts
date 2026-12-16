import { type APIResponse, expect } from '@playwright/test'

/** The endpoints answer 200 whatever the outcome, which is in the body. */
export async function okBody(res: APIResponse) {
	expect(res.ok()).toBeTruthy()

	return res.json()
}
