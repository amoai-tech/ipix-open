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

## Development

Linear owns task scope, priorities, dependencies and status; GitHub owns implementation and reviews. No task lock, reservation, claim token, lease, queue check, remote branch creation or routine coordinator approval is required to begin authorized work.

- Multiple agents may work on the same task and PR. Before edits, record a concise scope note on the existing PR (Linear if none) and inspect competing notes, branches and actual overlapping paths/resources. No acknowledgement is required. Offline: record scope locally, continue known independent work and reconcile before publishing.
- Use separate worktrees under the configured `ipix-open-wt/` directory. Base contributions on the current primary PR or established integration branch; otherwise current main. Reuse existing branches and publish tested commits as needed. Read-only review needs no branch or scope note.
- Follow [development.md](docs/ipix/development.md) for one primary PR per deliverable, deduplication at publication, independent contributions and safe integration handoffs. Coordinate actual overlapping writes; continue non-overlapping work. Protect other sessions' dirty changes regardless of their agent identity.
- Execute the task named in the user request. Select an unspecified or additional Linear task only on a direct user instruction to select work, such as “pick the next task”. Respect real technical dependencies and explicit scope holds. Use relevant skills and focused checks; use labeled fixtures for unfinished integrations without claiming live proof. Escalate material scope, security or destructive-action conflicts, not routine decisions.
- Keep required CI, reviewed migrations, authentication, RLS, organization isolation, exact-revision human approval for consequential actions and idempotent persistence intact. Production writes and deployment require applicable human approval. Merges require explicit human approval of the current PR head. After an approved head changes, request fresh review and rerun required CI; earlier approval does not authorize the new head. Update Linear with concise verified progress; Done requires combined acceptance evidence.
