---
name: graphify
description: "Use for cross-module iPix/OpenBot architecture, code relationships, change impact, callers and linked tests. Query a current local graph first for substantial work; use targeted source inspection when a graph is unavailable or incomplete."
---

# Graphify — local development intelligence

Use the official CLI, not another code indexer or production dependency. Graphify is static research context, not evidence of authentication, RLS, runtime behavior or approval enforcement.

## Setup (explicit developer action)

Pinned, locally verified release: [Graphify v0.9.129](https://github.com/Graphify-Labs/graphify/tree/10e7522ede1b4ddd1421bdc6c710988dfe9bc35a). [Official skill and references](https://github.com/Graphify-Labs/graphify/tree/10e7522ede1b4ddd1421bdc6c710988dfe9bc35a/skills/graphify) — ADAPT native commands; do not copy the whole skill or introduce parallel project skills. [Installation](https://docs.graphify.com/installation).

Use one isolated uv tool installation. If missing or updating an existing uv installation to the reviewed pin:

```sh
uv tool install 'graphifyy[sql]==0.9.129'
graphify --version
```

Optional user-global integrations: `graphify install --platform codex`, `graphify install --platform claude`, `graphify install --platform opencode`. Review their changes to user configuration; do not install into the project over this adapted skill. Codex invokes `$graphify`; Claude Code and OpenCode use `/graphify`. Recheck the executable with `command -v graphify` if multiple installations exist.

## Build and check

1. Use the exact task/PR revision in a separate clean worktree under the sibling `ipix-open-wt/` directory. Check existing worktrees first; never reset a dirty checkout. For read-only main review, use a dedicated detached worktree at verified origin/main. Some iPix worktrees use sparse checkout and omit `supabase/` and `config/`. In the dedicated worktree only, run `git config --bool extensions.worktreeConfig`; run `git sparse-checkout disable` only if it prints `true` and the checkout is sparse. If it prints `false` or is unset, use a complete checkout without changing shared settings.
2. Do not put credentials, local customer data or database dumps in the graph worktree. Use the committed `.graphifyignore` for focused iPix coverage. Graph outputs stay ignored and local.
3. From that root run:

```sh
bash scripts/graphify-local.sh refresh
bash scripts/graphify-local.sh check
```

The wrapper runs native `graphify extract . --code-only` followed by `graphify cluster-only . --no-label` for the report and visualization, rejects sparse/dirty source and hidden index flags, and records the exact commit, CLI version and content hashes of the graph, report and HTML only after a successful build. It needs Python 3 for the native cache configuration check, but no model or API key. Git-ignore handling must remain enabled; if a prior manual run used `--no-gitignore` or additional `--exclude` patterns, use a fresh graph worktree. Native extraction must replace or update the graph before it can be stamped; the old graph is retained as the incremental baseline. Explicit exclusions also protect local worktree copies and generated/scratch output. Reuse a passing index; refresh on a new commit, not on every read. No automatic hooks/watchers, production DB connections, cloud uploads or semantic model calls. Keep `graphify-out/` local. A passing check proves revision/content freshness, not complete parser coverage. Read extraction warnings and inspect any missing or unsupported sources directly. A failed check means use direct source or refresh a complete clean worktree.

## Query and verify

- Precise lookup: `graphify def buildOpenBotInstructions`, `graphify explain carriesTheServerToken`.
- Broad relationships: `graphify query "How does OpenBot connect to Mastra?" --budget 2500`.
- SQL: inspect `supabase/schemas/05_shoot_functions.sql` and corresponding migrations/tests even if the SQL parser produces a match. An empty or approximate match does not mean the RPC is absent; use `git show HEAD:<path>` or exact source search. Check deployed Supabase schema/grants separately, read-only.
- PR review: `graphify prs 50 --repo amoai-tech/ipix-open --base main` from a verified base graph (read-only GitHub CLI). For changed definitions inspect exact PR head and source diff; use a separate head graph when justified. [Native PR review](https://docs.graphify.com/guides/pull-requests).
- Query tests, callers and paths using installed CLI help. Distinguish extracted from inferred edges. Excluded upstream harnesses, clients and examples are not covered; inspect their source directly when relevant.

Return file/line, commit, coverage gaps, tests and smallest safe next change. For a tiny lookup, source search is cheaper than a rebuild. For actual runtime, verify shipped OpenBot interfaces and authenticated behavior independently. Never infer the shared native Mastra runtime or migrated Planner is deployed from static source; inspect agent-mastra/ directly and verify runtime evidence.

[Native CLI reference](https://docs.graphify.com/reference/overview) — REFERENCE ONLY; keep the wrapper thin and use native extraction/query/PR capabilities.
