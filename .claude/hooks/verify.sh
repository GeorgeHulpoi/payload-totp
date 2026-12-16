#!/bin/bash
# Stop hook: Claude can't finish while lint, types or unit tests fail.
# Skips when the checked files are identical to the last passing run, so it
# also covers changes that were already committed.

MAX_BLOCKS=3 # then let Claude stop and tell the user, instead of looping
PATHS=(src test package.json pnpm-lock.yaml tsconfig.json jest.config.js eslint.config.js .swcrc)

input=$(cat)
cd "${CLAUDE_PROJECT_DIR:-$(dirname "$0")/../..}" || exit 1

state=$(git rev-parse --git-path claude-verify) || exit 1
mkdir -p "$state"

fingerprint() {
	git ls-files -z -co --exclude-standard -- "${PATHS[@]}" | xargs -0 shasum 2>/dev/null | shasum
}

current=$(fingerprint)
[ "$current" = "$(cat "$state/passed" 2>/dev/null)" ] && exit 0

# stop_hook_active is true when Claude is already continuing because of a Stop hook.
blocks=0
if printf '%s' "$input" | grep -Eq '"stop_hook_active"[[:space:]]*:[[:space:]]*true'; then
	blocks=$(cat "$state/blocks" 2>/dev/null || echo 0)
fi

failures=""
check() {
	local output
	if ! output=$("$@" 2>&1); then
		failures+="--- FAILED: $* ---"$'\n'"$(printf '%s\n' "$output" | grep -v '✓' | tail -n 60)"$'\n\n'
	fi
}

check pnpm lint
check pnpm exec tsc --noEmit
check pnpm test

if [ -z "$failures" ]; then
	printf '%s\n' "$current" >"$state/passed"
	rm -f "$state/blocks"
	exit 0
fi

if [ "$blocks" -ge "$MAX_BLOCKS" ]; then
	rm -f "$state/blocks"
	echo '{"systemMessage": "Lint, type check or tests are STILL FAILING; gave up after several attempts."}'
	exit 0
fi

echo $((blocks + 1)) >"$state/blocks"
{
	echo "Checks must pass before you finish. Fix the cause; do not weaken or skip tests or lint rules."
	echo "If you cannot fix it, tell the user exactly what still fails."
	echo
	printf '%s' "$failures"
} >&2
exit 2
