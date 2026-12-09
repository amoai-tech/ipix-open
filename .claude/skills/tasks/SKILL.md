---
name: tasks
description: Use to plan OpenBot/iPix implementation work and Linear tickets with source mapping, smallest implementation and measurable user outcomes.
---

# Tasks — iPix → OpenBot

**Source — ADAPT:** https://github.com/amoai-tech/ipixai/blob/13bf2af385ebbe68a78c652daf5cffa3db95df24/.agents/skills/tasks/SKILL.md

## OpenBot boundaries
- Follow [standalone iPix Open ownership](../README-ipix.md#architecture-status-and-ownership). The legacy `ipixai` repository supplies **migration references, not final live APIs**; architecture PR #3 merged on 2026-11-24; verify the accepted ADR and current implementation.
- Verify installed Bun/React/Vite code first. Respect the original `openbot-copy`, `openbot-data-access` and `openbot-screen-layout` skills. Do not copy old Next.js routes, secrets, or transports.
- Never use browser/model org, user, thread or run IDs as authority. Consequential actions require exact human approval, server-side tenant checks and idempotent durable readback.

## Delivery workflow

1. Verify exact Linear scope, dependencies, current head and existing PR/worktrees once at start/resume; recheck affected facts after a handoff, head or scope change. Follow the [development guide](../../../docs/ipix/development.md) for scope notes, parallel workstreams and safe shared PR publication. No task reservation or remote ref prerequisite.
2. Reuse the current plan and native functionality. For a routine fix use installed code/types and the smallest regression; do not rewrite a usable Linear issue or load unrelated skills. For substantial work map the smallest dependency-safe vertical slices, destination/source/version and COPY/ADAPT/REFERENCE ONLY when external examples apply.
3. For affected runtime contracts define actor, data owner, human approval, retry/failure behavior, acceptance criteria and real readback. Use isolated fixtures for unfinished integrations; do not claim live proof. Review-pending tasks can receive authorized independent contributions.
4. Focused checks → affected lint/types → applicable independent review → combined exact-head CI → human merge → post-merge readback when in scope. Contribute tested commits to the primary PR; use canonical publication only if none exists. One integration publisher at a time; apply the development guide’s review-state check before updating the shared head. Require fresh review and CI for a changed approved head. Update the existing Linear issue with concise evidence; Done only after combined acceptance.
## Example
Task: 'The new `ipix-open` app gets an editable plan from the **migrated** iPix Planner without depending on the legacy service.' Gate: authorized QA stream, human approval, one durable save and cross-org denial.
## Verify
Check task criteria against specific files, test command output, CI SHA, approved preview journey and rollback.
