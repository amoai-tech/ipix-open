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
[[ ! -L "$out" && ! -L "$stamp" && ! -L "$out/graph.json" && ! -L "$out/GRAPH_REPORT.md" ]] ||
  die "unexpected symlink in graph output"

graph_stamp() {
  printf '%s\n%s\n%s\n' "$revision" "$version" "$(git hash-object --no-filters "$out/graph.json")"
}

if [[ "$mode" == refresh ]]; then
  mkdir -p "$out"
  rm -f "$stamp"
  # Native incremental extraction. No models, live DB, cloud or Git hooks.
  graphify extract . --code-only --max-workers 4
  [[ -s "$out/graph.json" ]] || die "native extraction did not produce graph"
  # v0.9.129 extract writes JSON; native clustering generates the report and HTML.
  graphify cluster-only . --no-label
  [[ -s "$out/graph.json" && -s "$out/GRAPH_REPORT.md" ]] ||
    die "native extraction did not produce graph and report"
  [[ "$(git rev-parse HEAD)" == "$revision" && -z "$(git status --porcelain)" ]] ||
    die "source changed during extraction; refresh again"
  graph_stamp > "$stamp"
fi

[[ -s "$out/graph.json" && -s "$out/GRAPH_REPORT.md" && -f "$stamp" ]] ||
  die "no verified graph; run bash scripts/graphify-local.sh refresh"
[[ "$(cat "$stamp")" == "$(graph_stamp)" ]] ||
  die "stale graph or replaced graph; run bash scripts/graphify-local.sh refresh"
printf 'PASS: local Graphify index matches %s (%s)\n' "$revision" "$version"
