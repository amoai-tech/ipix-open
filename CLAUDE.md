# CLAUDE.md

**Before you change the API or the database, read
[docs/api-and-migrations.md](docs/api-and-migrations.md). Not optional.**

@AGENTS.md

**For every Supabase task**, read `.claude/skills/ipix-supabase/SKILL.md` first; the mandatory Supabase security and migration rules in AGENTS.md override upstream examples.

## iPix Open working rules
- Worktrees, branches and PRs: follow [AGENTS.md](AGENTS.md) and [docs/ipix/development.md](docs/ipix/development.md). Do not restate them here.
- For broad code questions, use Graphify when `command -v graphify` confirms it is installed. Follow [.claude/skills/graphify/SKILL.md](.claude/skills/graphify/SKILL.md), including its refresh steps. Otherwise, read the relevant source directly.
- Never merge, deploy, run `supabase db push`, or change production variables without explicit approval.
- Report PASS / FAIL / BLOCKED / NOT VERIFIED, and label evidence MOCK / LOCAL / INTEGRATION / LIVE.

- Master progress tracking: follow the iPix master progress tracking section in [AGENTS.md](AGENTS.md#ipix-master-progress-tracking); do not duplicate its rules here.


## Mandatory LangChain skill boundary

Before using any langchain-* skill, read .claude/skills/README-ipix-langchain.md. Its restrictions override upstream instructions for every agent and the lead.
