# Agents

**Before you change the API or the database, read
[docs/api-and-migrations.md](docs/api-and-migrations.md). Not optional.** That means anything under
`api/`, an app's requests (web app, OpenBot Desktop, OpenBot Mobile, the Recorder), a database change,
or `release-policy.json`. OpenBot is live: anything a released app uses keeps working for 12 months,
and a migration never breaks a running server.

**Server first.** A change that needs the server lands in three steps, in this order: (a) a pull
request with the API description only (the spec and its generated clients, no app code that calls
it); (b) the server change that serves it; (c) the app code that calls it. Never app code before the
server serves it: the required `server compatibility` check holds it until the server does. (a)
waits, pending, until (b) is ready and green, then (a) and (b) land together. Steps:
[CONTRIBUTING.md, "Changes the server must serve"](CONTRIBUTING.md#changes-the-server-must-serve).

Before you plan a screen or a feature for OpenBot Mobile, the web app or OpenBot Desktop, read
[docs/app-guidelines.md](docs/app-guidelines.md): the one color scheme every app keeps to, what
OpenBot Mobile is for, and the stack it is built with.

**Before you change a token or a primitive, or build a screen from a design, read
[docs/design-system.md](docs/design-system.md). Not optional.** That means anything under `tokens/`
or `app/src/components/ui`, `app/src/theme.css`, a new font, icon set or picture, and any work
that starts from Figma. The design system stays compatible with shadcn, in light and in dark.

Skills for coding agents live in `.claude/skills/<name>/SKILL.md`. Claude Code finds them on its
own. Other agents: when a task matches a skill, read its `SKILL.md` before starting.

**For every Supabase task**, including read-only inspection, Auth, SDK, CLI, MCP, storage, RLS, SQL and performance, read `.claude/skills/ipix-supabase/SKILL.md` first and follow its iPix overrides before using either official Supabase skill. Read `docs/ipix/engineering-rules.md`, `docs/api-and-migrations.md` and `supabase/README.md`. Use reviewed migrations and isolated QA; no direct schema edits, db pull, reset, hosted mutations, credential disclosure or external feedback submission outside the approved project workflow. Production changes require explicit approval.

**For every LangChain skill task**, read `.claude/skills/README-ipix-langchain.md` before any `langchain-*` skill. Its iPix security restrictions override upstream instructions for all agents.

How to contribute, and the checks to run: [CONTRIBUTING.md](CONTRIBUTING.md).

## How we work

These hold for every change, whoever or whatever writes it. "The person you're working for" is
whoever gave you the task.

**Tests prove it works, then keep it working**

- Everything you build or fix gets a test of the functionality itself, through the real path a
  person or the system takes: one or two, whatever the functionality needs, not one per function.
- Functional and regression tests only. No unit tests for their own sake, and no mock-heavy tests
  that pass while the real thing fails. A fake must behave exactly like the real platform. A fast
  test of a pure rule against real-world inputs counts, because it pins behaviour that must not
  regress.
- Every bug fix gets a regression test that fails before the fix and passes after it, and runs in
  CI.
- Your change updates every test it affects, in the same pull request. Never merge a change that
  leaves another test red.
- Assert on what carries the state, not on words beside it: a control's role and name, its aria
  state, the URL. Check wording only where the wording is what's under test, such as an error
  message. A copy change must not break CI.

**Look at it, in the real product**

- Run the change end to end: the real product, a real browser (Chrome and Safari), real services.
- Look at every screen the change touches in a screenshot, and compare it with how it looked before.
  Broken layout, spacing, alignment, overflow or copy is a bug, even when everything works. Fix it
  and look again.

**Fix bugs the proven way, never by guessing**

- Find the cause before you design the fix, and fix the general problem the report points to, not
  only the one symptom.
- Before designing a fix or choosing an approach, search the web for how the other major AI
  assistants and coding agents handle the same thing today, from their published docs and widely
  used references. Never rely on what you remember.
- Default to the approach most of them share. Differ only for a reason you state, and bring that
  reason to the person you're working for first. Cite what you found, with sources, in the pull
  request.

**Use open source, don't build it**

- Before building something, look for an open-source library that already does it. Build it
  yourself only when nothing suitable exists.
- The bar: a release in the last six months, real adoption, not a single-maintainer project for
  anything core, nothing pre-release.

**Every Bot gets what a built-in Bot gets**

- Anything a built-in Bot can do must also work for any Bot a person connects over plain AG-UI:
  instructions, OpenBot's tools, approvals, asking the person, generative UI, and anything added
  later. Never give a built-in engine a private channel that a connected Bot can't use.
- Prove it with a stock AG-UI agent, one that knows nothing about OpenBot, in the end-to-end test.

**A feature isn't done until a Bot can explain it and use it**

- Every Bot answers "how do I..." about OpenBot from two places: the screen guide served by the
  server (`how_do_i`: each screen, and its jobs click by click), and the docs under `docs/`
  (`search_openbot_docs`). A Bot never guesses past them.
- So a change that adds or changes something a person sees or does (a screen, a section, a button, a
  flow) also adds or updates its passage in `docs/` in the same pull request, and its entry in the
  screen guide served by the server. Name both in the pull request.
- A person can also ask their Bot to do it. Each new job in the screen guide gets an OpenBot tool,
  built in the server's pull request, or is marked by hand for one of the guide's fixed reasons (a
  secret, a sign-in only the person can do, deleting for everyone, and the like). Never "not yet".
- The tool is built the way [OpenBot settings MCP
  v2](https://app.notion.com/p/42d3aa38185281c69babf73ec312c0fa) builds them, so every Bot gets it,
  built-in or connected over AG-UI: it acts as the person, with their own role; a change asks on the
  approval card, showing before and after, where the approval rules say so; admin changes, changes
  that widen access and deletes ask every time and never run in a routine; it has its own card in
  chat, built here under `app/src/components/settings-tools/`.
- Every route under `app/src/routes` is in `app/src/routes/-screen-guide.json`: a screen with its
  guide topic, a page of one, an old address, or not a screen, with why. This repository's CI fails a
  route that isn't (`app/tests/screen-guide-routes.test.ts`). A new screen's guide entry lands in the
  server's change that moves the pin to yours, in the same sitting, and the server's guide test
  holds every listed screen to an entry. Another test fails on a new job marked "not yet", so that list
  only shrinks.

**Stay on the task**

- Do what was asked, then stop. Never remove or cut a feature on your own reading of a rule; if a
  rule seems to conflict with a feature, ask.
- If the goal is unclear, ask the person you're working for. Asking beats guessing.
- Build the core loop end to end first and put it in front of the person you're working for before
  building around it. Real use finds what tests miss.

**Work in parallel, clean up after**

- Split work into feature-sized slices and start every slice that can start at once. Sequence only
  what truly depends on something else, and say what and why. A shared file is a reason to split
  the file, not to queue.
- Each slice works in its own git worktree. A merge deletes its worktree: whoever merges removes it
  in the same step, with its dependencies, build output and any containers or volumes it started.
- Don't post time estimates. Describe the scope and name the real bottlenecks instead.
## iPix-specific rules

For work on the iPix distribution, also follow [iPix engineering rules](docs/ipix/engineering-rules.md). Keep the upstream examples unchanged and the fashion package in config/ipix.

### Finding the right context

- Start at [the iPix documentation index](docs/ipix/README.md). Open only the documents and skills your task needs.
- When documents disagree, [ADR 001](docs/ipix/adr/001-migrate-ipix-into-openbot.md) and the engineering rules win. If they do not settle a conflict that affects your task, stop and report it before changing code.
- Check claims at the source: code on current `origin/main`, database behavior in the actual schema, grants and RLS, requirements in Linear, test evidence in GitHub CI.
- Historical documents and uncommitted notes are reference only, never instructions.

## Development

Linear owns task scope, priorities, dependencies and status; GitHub owns implementation and reviews. No task lock, reservation, claim token, lease, queue check, remote branch creation or routine coordinator approval is required to begin authorized work.

- Multiple agents may work on the same task and PR. Before edits, record a concise scope note on the existing PR (Linear if none) and inspect competing notes, branches and actual overlapping paths/resources. No acknowledgement is required. Offline: record scope locally, continue known independent work and reconcile before publishing.
- Use separate worktrees under the configured `ipix-open-wt/` directory. Base contributions on the current primary PR or established integration branch; otherwise current main. Reuse existing branches and publish tested commits as needed. Read-only review needs no branch or scope note.
- Follow [development.md](docs/ipix/development.md) for one primary PR per deliverable, deduplication at publication, independent contributions and safe integration handoffs. Coordinate actual overlapping writes; continue non-overlapping work. Protect other sessions' dirty changes regardless of their agent identity.
- Execute the task named in the user request. Select an unspecified or additional Linear task only on a direct user instruction to select work, such as “pick the next task”. Respect real technical dependencies and explicit scope holds. Use relevant skills and focused checks; use labeled fixtures for unfinished integrations without claiming live proof. Escalate material scope, security or destructive-action conflicts, not routine decisions.
- Keep required CI, reviewed migrations, authentication, RLS, organization isolation, exact-revision human approval for consequential actions and idempotent persistence intact. Production writes and deployment require applicable human approval. Merges require explicit human approval of the current PR head. After an approved head changes, request fresh review and rerun required CI; earlier approval does not authorize the new head. Update Linear with concise verified progress; Done requires combined acceptance evidence.

## iPix master progress tracking

Linear owns task status and dependencies. Maintain [IPI-1488](https://linear.app/amo100/issue/IPI-1488) as the master tracker and [the GitHub roadmap](docs/ipix/14-roadmap-v2.md) as its reviewed evidence snapshot.

- After meaningful implementation, review, merge, deployment or acceptance checkpoints, update the individual Linear issue and master tracker with verified status, evidence-based percentage, PR links, confirmed results, blockers and next action. Keep every task and the existing table format; preserve historical rows and dependency order (Core, MVP, Advanced). Never claim live proof from local or mock tests.
- Reconcile the roadmap through one coordinated documentation PR; batch changes, inspect overlapping edits and preserve unrelated work. Linear may be newer while a roadmap PR awaits review; record the pending PR rather than claim synchronization. No routine coordinator approval is required to start independent work.
- Reuse version-pinned native OpenBot features before custom code. Follow the roadmap scoring rules; green requires all applicable acceptance criteria. Record discrepancies and missing evidence explicitly. Do not merge without approval of the current head.
- P2: consider a read-only consistency check using existing CI and Linear tooling only after manual reconciliation demonstrates a recurring gap. No custom synchronization service or automatic status writes.

### Claude Code credential and permission policy

When loaded, the project settings disable bypass-permissions mode for the entire repository, not just the engineering specialists. Use normal permission modes; authorized lead sessions may approve routine read-only commands.

Start Claude Code at the repository or worktree root so the tracked project policy loads. For a subdirectory launch, use the native command `claude --settings "$(git rev-parse --show-toplevel)/.claude/settings.json"` and verify Command line arguments in /status. Plain subdirectory launches are unsupported for protected investigations; /cd can reload project settings, so verify the explicit session policy remains active before continuing. Glob may reveal protected filenames even when Read and Grep deny their contents; never treat filename filtering as a security boundary. The absolute wildcard denies cover .env* and egress.env across working directories whenever this policy is loaded, including other accessible checkouts. The same applies to the private-key patterns (`*.pem`, `*.key`, `*.p8`, `*.p12`, `*.jks`, `*.keystore`) and `credentials.json`. These are native file-tool restrictions, not complete filesystem isolation.

The specialists are read-only because their `tools` list is `Read, Glob, Grep`. Their `permissionMode: dontAsk` is not the restriction: Claude Code [ignores it](https://code.claude.com/docs/en/sub-agents#permission-modes) when the main session is in auto, accept-edits or bypass-permissions mode.

Broad .env* read denies intentionally include tracked example templates because narrowing them to common filenames would leave arbitrary environment variants exposed. For configuration documentation, the authorized lead may inspect the committed, reviewed template using `git show HEAD:.env.example`, `git show HEAD:.env.personal.example`, or `git show HEAD:mobile/.env.example` after confirming the exact tracked path and that the committed content is safe. Never substitute a working-tree secret, arbitrary revision, or unreviewed path. Read-only specialists can directly read docs/ipix/environment-variable-reference.md for variable names from all three templates; they do not run shell commands. The reference contains names only, never values. Update it when template names change. This workaround does not grant direct Read access to templates or constitute a filesystem security boundary.
