#!/usr/bin/env bash
# Local developer tooling only. Use the official Graphify CLI, not a second indexer.
set -euo pipefail

die() { printf 'Graphify: %s\n' "$*" >&2; exit 1; }
mode="${1:-check}"
[[ $# -le 1 && ( "$mode" == check || "$mode" == refresh ) ]] ||
  die "usage: bash scripts/graphify-local.sh [check|refresh]"
root="$(git rev-parse --show-toplevel)"
cd "$root"
# A sparse checkout silently omits tracked files, including Supabase in iPix.
[[ "$(git config --bool core.sparseCheckout || true)" != true ]] ||
  die "sparse checkout; use a separate complete worktree (see the Graphify skill)"
if git ls-files -t | grep '^S ' >/dev/null; then
  die "skip-worktree files; use a complete worktree"
fi
[[ -z "$(git status --porcelain)" ]] ||
  die "checkout has changes; use source inspection or a clean worktree"
command -v graphify >/dev/null || die "install graphifyy[sql]==0.9.129 with uv"
# Keep the canonical project skill under Git control; no implicit skill refresh.
export GRAPHIFY_NO_AUTO_REFRESH=1
version="$(graphify --version)"
[[ "$version" == 'graphify 0.9.129' ]] ||
  die "expected graphify 0.9.129; see the Graphify skill"
revision="$(git rev-parse HEAD)"
out=graphify-out
stamp="$out/ipix-revision"
artifacts=("$out/graph.json" "$out/GRAPH_REPORT.md" "$out/graph.html")
check_output_paths() {
  local path
  for path in "$out" "$stamp" "${artifacts[@]}" "$out/.graphify_build.json"; do
    [[ ! -L "$path" ]] || die "unexpected symlink in graph output"
  done
}

check_output_paths
# v0.9.129 remembers --no-gitignore across manual and incremental runs.
# Refuse that cache rather than certify an index that can contain ignored files.
if [[ -e "$out/.graphify_build.json" ]]; then
  python3 - "$out/.graphify_build.json" <<'PYCONFIG' ||
import json
import sys

with open(sys.argv[1], encoding="utf-8") as f:
    config = json.load(f)
sys.exit(0 if isinstance(config, dict) and config.get("gitignore", True) is True else 1)
PYCONFIG
    die "native Git-ignore handling disabled or invalid; use a fresh graph worktree"
fi

require_artifacts() {
  local path
  check_output_paths
  for path in "${artifacts[@]}"; do
    [[ -f "$path" && -s "$path" ]] ||
      die "no verified graph; missing or empty $path; run bash scripts/graphify-local.sh refresh"
  done
}

graph_stamp() {
  printf '%s\n%s\n' "$revision" "$version"
  git hash-object --no-filters "${artifacts[@]}"
}

if [[ "$mode" == refresh ]]; then
  mkdir -p "$out"
  rm -f "$stamp"
  # Native incremental extraction. No models, live DB, cloud or Git hooks.
  graphify extract . --code-only --max-workers 4
  [[ -s "$out/graph.json" ]] || die "native extraction did not produce graph"
  # v0.9.129 extract writes JSON; native clustering generates the report and HTML.
  check_output_paths
  # Require new report and visualization, not leftovers from a previous run.
  rm -f "$out/GRAPH_REPORT.md" "$out/graph.html"
  graphify cluster-only . --no-label
  require_artifacts
  [[ "$(git rev-parse HEAD)" == "$revision" && -z "$(git status --porcelain)" ]] ||
    die "source changed during extraction; refresh again"
  content="$(graph_stamp)" || die "cannot hash graph artifacts"
  printf '%s\n' "$content" > "$stamp"
fi

require_artifacts
[[ -f "$stamp" ]] ||
  die "no verified graph; run bash scripts/graphify-local.sh refresh"
content="$(graph_stamp)" || die "cannot hash graph artifacts"
[[ "$(cat "$stamp")" == "$content" ]] ||
  die "stale graph or replaced graph; run bash scripts/graphify-local.sh refresh"
printf 'PASS: local Graphify index matches %s (%s)\n' "$revision" "$version"
