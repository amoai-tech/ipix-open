#!/usr/bin/env bash
# Read-only native sync preview. Explicit reviewed UUID allowlist; no issue text import.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
if [[ ! -f .tasksmd.json || ! -f docs/ipix/tasks-queue.md ]]; then
  echo "Run from the configured iPix Open checkout" >&2
  exit 1
fi
: "${LINEAR_API_KEY:?Use an authorized local read-only Linear credential}"
export DO_NOT_TRACK=1
umask 077
tmp=$(mktemp -d)
trap 'rm -f "$tmp/raw.md" "$tmp/preview.md"; rmdir "$tmp"' EXIT
filter='{"team":{"key":{"eq":"IPI"}},"id":{"eq":"1ec4e0dc-ad68-4235-839a-d0846b685458"},"state":{"type":{"in":["unstarted"]}}}'
npx -y @tasks-md/cli@0.10.2 sync linear --team IPI --filter "$filter" --max 2 --output "$tmp/raw.md" >&2
python3 - "$tmp/raw.md" "$tmp/preview.md" <<'PY'
import pathlib, re, sys
raw = pathlib.Path(sys.argv[1]).read_text()
ids = re.findall(r'^  - \*\*ID\*\*: (.+)$', raw, re.M)
priorities = re.findall(r'^## (P[0-3])$', raw, re.M)
if not ids:
    print("No eligible allowlisted issue; preserve existing claims and reconcile manually.", file=sys.stderr)
    sys.exit(2)
if ids != ["linear-IPI-1512"] or len(priorities) != 1:
    raise SystemExit("Unexpected Linear sync result; no queue changes")
priority = priorities[0]
pathlib.Path(sys.argv[2]).write_text(
    f"# Tasks\n\n## {priority}\n\n"
    "- [ ] Review database inventory scope\n"
    "  - **ID**: ipi-1512\n"
    "  - **Details**: https://linear.app/amo100/issue/IPI-1512\n"
    "  - **Blocked**: coordinator-review\n"
)
PY
npx -y @tasks-md/lint@0.10.2 "$tmp/preview.md" >&2
cat "$tmp/preview.md"
