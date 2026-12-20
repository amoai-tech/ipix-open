# CLAUDE.md

**Before you change the API or the database, read
[docs/api-and-migrations.md](docs/api-and-migrations.md). Not optional.**

@AGENTS.md

## iPix Open working rules
- One Linear issue = one worktree under /home/sk/ipix-open-wt/ = one PR. Branch from a freshly fetched origin/main (the main checkout can be far behind).
- Run at most 2 agents at once (30 GiB machine). Run focused tests before full suites.
- Query graphify (graphify query "...") before broad reads; run graphify update . after code changes. graphify-out/ is gitignored.
- Never merge, deploy, run supabase db push, or change production variables without explicit approval.
- Report PASS / FAIL / BLOCKED / NOT VERIFIED. Label evidence MOCK / LOCAL / INTEGRATION / LIVE.
