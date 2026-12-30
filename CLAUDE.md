# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

`payload-totp` is a Payload CMS 3.x plugin that adds TOTP two-factor authentication to one auth collection. `src/` is the published plugin, `dev/` is a Next.js + Payload app used for development and e2e tests.

## Commands

Use pnpm 10.

```sh
pnpm dev                      # dev app on PORT (default 3000); needs dev/.env, see dev/.env.example (MongoDB)
pnpm build                    # copy styles, emit types (tsc, also the type check), compile with swc to dist/
pnpm lint                     # eslint ./src only (lint:fix to fix)
pnpm dev:generate-types       # after changing dev collections/globals
pnpm dev:generate-importmap   # after adding/renaming components referenced by path string

pnpm test                                        # jest, matches test/**/*.spec.ts
pnpm test test/getSafeBackURL.int.spec.ts        # one file
pnpm test -t "name"                              # by test name

pnpm dev:build && pnpm e2e:test                  # Playwright
pnpm e2e:test e2e/setup-totp.spec.ts             # one spec
```

The e2e tests run the **production build** of the dev app (`pnpm dev:start`), so rerun `pnpm dev:build` after any change in `src/` or `dev/`. First run also needs `pnpm exec playwright install`.

A `Stop` hook (`.claude/hooks/verify.sh`) runs lint, the type check and jest when `src/`, `test/` or the tooling config changed, and blocks finishing while they fail. It does not run e2e: run the relevant spec yourself after changing UI or auth flows.

CI runs lint, jest and e2e on pull requests. Creating a GitHub release publishes to npm.

## Architecture

### Session model

A user logs in normally, then exchanges a code for a second cookie, `<cookiePrefix>-totp`: a JWT holding `userId`, `originalStrategy`, `sid`, the ID of the Payload session, and `enrollment`, an HMAC of the user's current secret (`src/setCookie.ts`, `src/utilities/enrollment.ts`). The plugin's auth strategy (`src/strategy.ts`) is placed **first** in the collection's strategies. It verifies that cookie, delegates to the original strategy, checks that `sid` is the session of the user it returned and that `enrollment` still matches the stored secret, and returns the same user with `_strategy: 'totp'`. Everything else decides "verified" by checking `user._strategy` is `totp` (or `api-key`, which is exempt).

Invariants to keep:

- The cookie must never name the TOTP strategy as `originalStrategy`; it would recurse until the heap is exhausted. When the current strategy is already `totp`, use `resolveOriginalStrategy`.
- The refresh hook only renews an existing valid cookie (`readTotpCookie`). Writing one otherwise would grant verified status without a code.
- Removing or replacing a secret must end every session verified with it. That follows from `enrollment`, so every place that writes or trusts the cookie has to check it.
- A code verifies only the session it was entered in, so that logging out ends it. Both `strategy.ts` and `readTotpCookie` compare the cookie's `sid` with `user._sid`; with only the first, the refresh hook would turn the cookie of an ended session into one for the current session. `_sid` is `undefined` with `useSessions: false`, where there is no session to tie the cookie to.
- The endpoints must reject users of other auth collections, because secrets are looked up by `user.id` in `pluginOptions.collection` and IDs can collide.
- Another user's TOTP is only touched after both `isAdministrator` and `findUpdatableUser`. Decide "is this me" on the ID of the document found, not on the one in the request: databases match some IDs case-insensitively.

### Config wiring (`src/index.ts`)

`payloadTotp` wraps the access functions of every collection and global in `totpAccess` (`src/totpAccess.ts`), and adds the fields, hooks, endpoints, admin provider and views. Collections Payload adds after plugins run (jobs, folders, query presets, locks) are wrapped separately in `onInit` by `wrapPayloadCollections`.

- `disabled: true` takes an early-return path that must keep the database schema the same: `totpSecret` and the `totp-attempts` collection stay registered, with no behaviour attached. Any new persisted field or collection has to be added to both paths.
- `pluginOptions` is stored at `config.custom.totp`, where `totpAccess` reads it, since users can also apply `totpAccess` by hand.
- `hasTotp` is a virtual field computed in `afterRead` from the hidden `totpSecret`. `totpSecret` is only read through `getTotpSecret`, which throws when the read fails: returning `undefined` would make an enrolled user pass for one without TOTP.
- `forceSetup` is enforced both in `totpAccess` and in the admin provider. During setup, only the user's own document stays readable (`allowOwnDocumentDuringSetup`), because `me` needs it.

### Admin UI

`TOTPProvider` redirects to the verify/setup views in two places: on the server (`Provider/index.tsx`) and on the client after login (`Provider/index.client.tsx`). Keep their conditions in sync. The server side gets the path from the `x-pathname` header set by the app's `proxy.ts`; without it, redirects loop.

Components are referenced by path string (`payload-totp/rsc#TOTPSetup`) and must be exported from `src/exports/rsc.ts`. The `back` query parameter is untrusted, so always pass it through `getSafeBackURL`. The admin and API routes are configurable, so build URLs from the config rather than hardcoding `/admin` or `/api`.

### Brute-force lockout (`src/utilities/codeAttempts.ts`)

`/verify-totp` and `/remove-totp` call `countCodeAttempt` **before** validating the code, using an atomic `$inc`, so parallel guesses are bounded. The limits are the collection's `maxLoginAttempts` and `lockTime`. The count lives in `totp-attempts` rather than on the user because Payload's login, refresh and logout write back a stale user document. Database calls there deliberately omit `req`: a transaction would hide the count from parallel requests.

## Tests

- `test/` calls handlers, hooks and the plugin function directly with mocked `next/headers.js` and Payload objects; no database or server.
- `e2e/` specs call `useApp(options)` (`e2e/fixtures.ts`) at the top of a describe. It gives that describe its own dev server, database and page, and returns an `App` (`e2e/app.ts`) with the shared steps: `signUp`, `login`, `setupTotp`… Paths are relative to the server, so specs never build URLs. It also sets the describe's mode, so don't call `test.describe.configure` next to it.
- Plugin options reach the server as environment variables read by `dev/payload.config.ts`, so testing a new option means adding it to `ServerOptions` and the `env` in `e2e/server.ts`, and to the dev config.
- Don't add sleeps or typing delays to e2e steps; wait for what the page needs, as `typeCode` and the form checks in `App` do.
- `dev/app/(payload)/admin2` and `api2` exist for the custom-routes spec.

## Conventions

- Relative imports in `src/` need the `.js` extension (NodeNext ESM), including for `.ts`/`.tsx` files; Next imports too (`next/headers.js`).
- `package.json` `exports` point to `src/`; `publishConfig` overrides them with `dist/` on publish. Change both when adding an entry point. Only pnpm applies that override, so publish with `pnpm publish`: `npm publish` ships the `src/` paths, which are not in the package.
- A new translation key goes in `src/i18n/types.ts` and every language file. `prompts/translate-i18n.md` describes the translation process; a new language must also be registered in `src/i18n/index.ts`.
- User-facing options and behaviour are documented in `README.md`; update it with the change.
