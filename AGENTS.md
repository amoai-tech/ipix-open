# Agents

**Before you change the API or the database, read
[docs/api-and-migrations.md](docs/api-and-migrations.md). Not optional.** That means anything under
`api/`, an app's requests (web app, OpenBot Desktop, the phone app, the Recorder), a database change,
or `release-policy.json`. OpenBot is live: anything a released app uses keeps working for 12 months,
and a migration never breaks a running server.

Before you plan a screen or a feature for the phone app, the web app or OpenBot Desktop, read
[docs/app-guidelines.md](docs/app-guidelines.md): the one color scheme every app keeps to, what the
phone app is for, and the stack it is built with.

**Before you change a token or a primitive, or build a screen from a design, read
[docs/design-system.md](docs/design-system.md). Not optional.** That means anything under `tokens/`
or `app/src/components/ui`, `app/src/theme.css`, a new font, icon set or picture, and any work
that starts from Figma. The design system stays compatible with shadcn, in light and in dark.

Skills for coding agents live in `.claude/skills/<name>/SKILL.md`. Claude Code finds them on its
own. Other agents: when a task matches a skill, read its `SKILL.md` before starting.

How to contribute, and the checks to run: [CONTRIBUTING.md](CONTRIBUTING.md).

## iPix-specific rules

For work on the iPix distribution, also follow [iPix engineering rules](docs/ipix/engineering-rules.md). Keep the upstream examples unchanged and the fashion package in config/ipix.

## Task Management

Linear remains the authority for product scope, ownership, dependencies and
completion. TASKS.md is a small execution queue, not a second backlog.
Use the project-local next-task skill for one task per session. Recheck live
Linear and GitHub ownership before claiming; reuse the issue-specific worktree.
The file backend is best-effort: one coordinator must serialize claims; it is
not a collision-free fleet. Stop on unavailable evidence or unchanged blockers.
Remove a task only after its Linear acceptance criteria and completion are
verified; keep PR-review or deployment-pending work in the queue.
Do not merge, publish, deploy, or make sensitive changes without the required
human approval. Do not roam into other repositories or automatically add work.
