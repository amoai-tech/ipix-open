---
name: next-task
description: Select one Linear-linked iPix Open task from TASKS.md and work on it under the repository approval rules. Supports an exact task ID.
---

# Next Task

Adapted from the tasks.md CLI 0.10.2 installation:
https://github.com/tasksmd/tasks.md/blob/main/INSTALL.md
https://github.com/tasksmd/tasks.md/tree/main/commands/claude/skills/next-task

Follow AGENTS.md and docs/ipix/engineering-rules.md before any work.
Linear is authoritative; the file queue is only a curated execution aid.
This command never inherits standing merge or production approval.

1. Confirm the git root is iPix Open and inspect current status, origin/main,
   worktrees and existing PRs. Preserve unrelated edits.
2. Read root TASKS.md and its policies. For an exact argument, use only that
   exact ID; refuse missing, duplicate, claimed or blocked targets.
   Without an argument, use the native read-only picker:
   `DO_NOT_TRACK=1 npx -y @tasks-md/cli@0.10.2 pick --backend tasks-md --json`.
   If the result is outside this repo or root queue, stop.
3. Read live Linear issue, dependencies, owner and PRs. Stop if unavailable,
   already complete, in review, blocked, or owned by another active agent.
   Resume existing approved work only with its owner's coordination.
   A Todo status alone is not evidence of readiness.
4. The file backend cannot guarantee atomic claims. Only a single designated
   coordinator may serialize claims on the shared queue. If exclusive
   coordination cannot be established, report the candidate and stop.
   The coordinator records (@agent-id) before implementation; never claim on
   a stale branch or overwrite another claim.
5. Use the issue-specific worktree under /home/sk/ipix-open-wt/. Read the
   existing tasks and task-verifier skills. Plan only the remaining gap,
   reuse native functionality and run focused tests.
6. Record results and open or update the issue PR for human review when
   authorized. Do not merge, deploy, migrate production, publish, pay, delete,
   close unrelated PRs or change other repositories automatically.
7. Keep the task queued while review or deployment verification is pending.
   Only the coordinator removes it after Linear completion and required
   evidence are verified. Do not mark Done on implementation alone.
8. Report PASS, FAIL, BLOCKED or NOT VERIFIED with the evidence and next
   action. Stop after one task, or immediately if none is actionable.
   Do not auto-enrich unchanged blockers, roam, or start an audit cascade.

The native CLI handles format and priority; iPix owns authorization and
completion. Do not run the upstream installer over this adapted skill
without reviewing the generated changes.
