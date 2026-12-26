# iPix Open — Engineering Rules

This repository (`/home/sk/ipix-open/`) is the canonical new iPix application. Legacy `ipixai` is a migration source, **not** an ongoing production backend dependency. Read the current Linear issue, inspect code and installed versions, and reuse upstream OpenBot behavior before implementing custom changes.

## Permanent worktree location — mandatory

**On the iPix development workstation (user `sk`), all development worktrees must reside under `/home/sk/ipix-open-wt/`. Never create iPix Open development worktrees in `/tmp/`, `~/.worktrees/`, or the legacy iPix repository.**

On other developer machines, use the dedicated sibling `ipix-open-wt/` directory beside the canonical checkout. CI-managed checkouts are not developer worktrees and are exempt from this local path requirement.

- Main repository: `/home/sk/ipix-open/` (do not modify or reset its unrelated changes).
- Development worktrees: `/home/sk/ipix-open-wt/ipi-NNNN-short-description/`.
- Backups: `/home/sk/openbot-backups/` (never a worktree).
- Check `git worktree list --porcelain` and existing branches before creating or moving a worktree. Preserve local changes; do not delete worktrees with uncommitted work.
- If old paths are prunable, verify they are stale before `git worktree prune`. Never prune to conceal an active worktree.
- Create new worktrees from the verified current primary PR head or established integration branch; otherwise current `origin/main`. Multiple workstreams per issue are allowed. Do not modify the main checkout.

## Application boundaries

- Canonical iPix application configuration: `config/ipix/`. Preserve `examples/` as upstream references; do not use an example directory as the production app.
- Conditional owner correction (26 Dec 2026): [ADR 001](adr/001-migrate-ipix-into-openbot.md) approves Option A as the target for shoot drafting via the existing user-authorized Supabase MCP, subject to Plan 20 evidence and security gates. The following Mastra Planner placement remains the runtime baseline until those gates pass; Mastra remains the canonical specialist runtime.
- Canonical iPix Mastra destination: `agent-mastra/` (IPI-1489, owner correction 2026-12-21). Extend the native OpenBot Mastra registry with Production Planner and additional approved agents in one private service per environment. `services/ipix-planner/` is migration source and temporary rollback only; reuse its audited logic and tests. No duplicate runtime, gateway, guidance receiver, memory or approval system. Keep iPix agent modules under `agent-mastra/src/mastra/ipix/` (proposed), with minimal native registry imports; preserve upstream examples. Build, sign, verify and pin the extended image before activation; the signed upstream image does not contain iPix agents. See ADR 001 for mandatory authorization and release gates.
- Plan a separate Railway project patterned on [MDE OpenBot v2](https://railway.com/project/d456d918-b057-4685-ac5a-6f584ccf8ac5), with isolated development and production environments. Keep existing iPix deployments until separately approved cutover; no provisioning or production changes authorized by this rule.
- OpenBot / CopilotKit owns AI UI; Mastra owns agents/workflows; Supabase Auth + RLS and server membership checks own access; Supabase owns durable fashion data; Cloudinary owns media.
- Never treat a shared harness token, browser `orgId`, user metadata or model output as end-user authorization. Require real per-user identity and Org A/B isolation proof before customer data access.
- AI proposals require human review and server-side validation of the exact approved revision before idempotent durable writes. No autonomous publishing, payments or deletions.

## Shipping

Work in a separate issue/workstream-specific worktree; follow [development collaboration](development.md). Follow the project's existing Bun/CI scripts, run focused tests and lint before broader checks, verify real user journeys, and retain exact-commit evidence. Do not merge PRs without explicit human approval of the current head and required CI; an approval of an earlier revision is not authorization to merge a changed head. Do not complete or release affected functionality if applicable auth, isolation, persistence, legal entitlement or backend deployment gates remain unproven. Continue authorized independent work with isolated fixtures; never use them as live acceptance evidence.
