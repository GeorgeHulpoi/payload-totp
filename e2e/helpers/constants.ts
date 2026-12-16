import { en } from '../../src/i18n/en.js'

/** The user `app.createFirstUser()` creates. */
export const ADMIN = { email: 'human@domain.com', password: '123456' }

export const DASHBOARD_URL = /^(.*?)\/admin$/
export const SETUP_URL = /^(.*?)\/admin\/setup-totp(\?back=.*?)?$/
export const VERIFY_URL = /^(.*?)\/admin\/verify-totp(\?back=.*?)?$/

export const MESSAGES = {
	addCodeManually: en.totpPlugin.setup.addCodeManually,
	alreadySet: en.totpPlugin.errors.alreadySet,
	error: 'An error has occurred.',
	incorrectCode: en.totpPlugin.setup.incorrectCode,
	locked: 'This user is locked due to having too many failed login attempts.',
	unauthorized: 'Unauthorized, you must be logged in to make this request.',
}
