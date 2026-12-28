import { expect, type Locator } from '@playwright/test'
import { Secret, TOTP } from 'otpauth'

import { ADMIN } from './constants'

/** Same settings as the plugin. The label is for the authenticator app; codes ignore it. */
const totpFor = (totpSecret: string) =>
	new TOTP({
		algorithm: 'SHA1',
		digits: 6,
		issuer: 'Payload',
		label: ADMIN.email,
		period: 30,
		secret: Secret.fromBase32(totpSecret),
	})

export const generateCode = (totpSecret: string) => totpFor(totpSecret).generate()

/** A code outside the steps the endpoints accept, now and for the next few minutes. */
export function wrongCode(totpSecret: string) {
	const totp = totpFor(totpSecret)
	const accepted = new Set<string>()

	for (let step = -2; step <= 10; step++) {
		accepted.add(totp.generate({ timestamp: Date.now() + step * 30_000 }))
	}

	let code = 0

	while (accepted.has(code.toString().padStart(6, '0'))) {
		code++
	}

	return code.toString().padStart(6, '0')
}

/**
 * Types a code one key at a time, and checks that the input moves the focus along.
 *
 * While the page is hydrating, a key may do nothing, and the input takes the focus back to
 * its first box once, when it mounts. The digit is then typed again, always into an empty
 * box: typing over a digit also moves the focus, which would hide a broken input.
 */
export async function typeCode(firstBox: Locator, code: string) {
	const boxes = firstBox.locator('xpath=../input')
	const last = code.length - 1

	for (let index = 0; index < last; index++) {
		const box = boxes.nth(index)

		await expect(async () => {
			if (await box.inputValue()) {
				await box.press('Backspace')
			}

			await box.press(code[index])
			await expect(boxes.nth(index + 1)).toBeFocused({ timeout: 250 })
		}).toPass({ timeout: 15_000 })
	}

	// The last digit submits the form.
	await boxes.nth(last).press(code[last])
}
