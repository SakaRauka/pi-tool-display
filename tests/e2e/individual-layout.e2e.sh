#!/usr/bin/env bash
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
EXTENSION="$(cd "$HERE/../.." && pwd)"
WORK="$(mktemp -d -t ptd-individual-e2e-XXXXXX)"
AGENT="$WORK/agent"
REPO="$WORK/repo"
mkdir -p "$AGENT" "$REPO"

cleanup() {
	rm -rf "$WORK"
}
trap cleanup EXIT

printf 'Release checklist\n' > "$REPO/notes.md"
printf 'Ship v1\n' > "$REPO/todo.md"
printf 'Draft plan\n' > "$REPO/plan.md"

PI_BIN="${PI_BIN:-$EXTENSION/node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js}"
if [ -f "$PI_BIN" ]; then
	PI_CMD=(node "$PI_BIN")
else
	PI_CMD=(pi)
fi

(
	cd "$REPO"
	PI_CODING_AGENT_DIR="$AGENT" "${PI_CMD[@]}" -ne \
		-e "$EXTENSION/index.ts" \
		-e "$HERE/faux-run.ts" \
		--provider faux --model faux-1 --no-session -p "Check the workspace"
) > "$WORK/out.txt" 2> "$WORK/err.txt"

grep -q "All done after two tool turns." "$WORK/out.txt"

cd "$EXTENSION"
npx tsx --import ./tests/setup/agent-dir.ts --test tests/index-integration.test.ts tests/tool-overrides-registration.test.ts > /dev/null

echo "individual layout e2e passed"
