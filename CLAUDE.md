# CLAUDE.md

**Before you change the API or the database, read
[docs/api-and-migrations.md](docs/api-and-migrations.md). Not optional.**

@AGENTS.md

## iPix Open working rules
- Worktrees, branches and PRs: follow [AGENTS.md](AGENTS.md) and [docs/ipix/development.md](docs/ipix/development.md). Do not restate them here.
- For broad code questions, use graphify when `command -v graphify` finds it, following [.claude/skills/graphify/SKILL.md](.claude/skills/graphify/SKILL.md) (including its refresh steps). If it is not installed, read the relevant source directly.
- Never merge, deploy, run `supabase db push`, or change production variables without explicit approval.
- Report PASS / FAIL / BLOCKED / NOT VERIFIED, and label evidence MOCK / LOCAL / INTEGRATION / LIVE.
