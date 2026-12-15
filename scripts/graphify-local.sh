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
index_flags="$(git ls-files -v)" || die "cannot inspect tracked files"
if grep '^S ' >/dev/null <<< "$index_flags"; then
  die "skip-worktree files; use a complete worktree"
fi
if grep '^[a-z] ' >/dev/null <<< "$index_flags"; then
  die "assume-unchanged files; use a complete worktree"
fi
[[ -z "$(git status --porcelain --untracked-files=normal)" ]] ||
  die "checkout has changes; use source inspection or a clean worktree"
command -v graphify >/dev/null || die "install graphifyy[sql]==0.9.129 with uv"
command -v python3 >/dev/null || die "install python3 for graph validation"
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
# v0.9.129 remembers --no-gitignore and --exclude across manual runs.
# Refuse a cache that can change the committed scan scope.
if [[ -e "$out/.graphify_build.json" ]]; then
  python3 - "$out/.graphify_build.json" <<'PYCONFIG' ||
import json
import sys

with open(sys.argv[1], encoding="utf-8") as f:
    config = json.load(f)
valid = (
    isinstance(config, dict)
    and config.get("gitignore", True) is True
    and config.get("excludes", []) == []
)
sys.exit(0 if valid else 1)
PYCONFIG
    die "native Git-ignore handling disabled, additional exclusions configured or invalid; use a fresh graph worktree"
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

# Native extraction uses the existing graph as its incremental baseline and
# atomically replaces it on success. A no-op must not certify the old artifact.
graph_identity() {
  python3 - "$out/graph.json" <<'PYIDENTITY'
import os
import sys

try:
    graph = os.stat(sys.argv[1])
except FileNotFoundError:
    sys.exit(0)
print(graph.st_dev, graph.st_ino, graph.st_mtime_ns, graph.st_ctime_ns)
PYIDENTITY
}

if [[ "$mode" == refresh ]]; then
  mkdir -p "$out"
  rm -f "$stamp"
  # Native incremental extraction. No models, live DB, cloud or Git hooks.
  previous_graph="$(graph_identity)" || die "cannot inspect previous graph"
  graphify extract . --code-only --max-workers 4
  check_output_paths
  [[ -f "$out/graph.json" && -s "$out/graph.json" ]] || die "native extraction did not produce graph"
  current_graph="$(graph_identity)" || die "cannot inspect extracted graph"
  [[ "$current_graph" != "$previous_graph" ]] ||
    die "native extraction did not replace graph; use a fresh graph worktree"
  # v0.9.129 extract writes JSON; native clustering generates the report and HTML.
  # Require new report and visualization, not leftovers from a previous run.
  rm -f "$out/GRAPH_REPORT.md" "$out/graph.html"
  graphify cluster-only . --no-label
  require_artifacts
  [[ "$(git rev-parse HEAD)" == "$revision" && -z "$(git status --porcelain --untracked-files=normal)" ]] ||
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
