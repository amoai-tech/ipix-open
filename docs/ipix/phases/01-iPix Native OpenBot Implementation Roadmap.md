> Reference checklist only. The [canonical execution roadmap](../02-openbot-implementation-roadmap.md), [delivery tracker](../14-roadmap-v2.md), ADR and live Linear govern execution. This historical prompt does not authorize implementation, upgrades or deployment.

 # **Master prompt — iPix Native OpenBot Implementation Roadmap**

Copy this prompt into your development agent. It instructs the agent to examine the actual codebase, reuse native OpenBot functionality, create a dependency-ordered implementation plan and submit a documentation PR.

# iPix Open — Native OpenBot Core, MVP and Advanced Implementation Roadmap

## 1. Role and objective

Act as a senior product architect, OpenBot specialist, AI engineer and technical project manager.

Review the current iPix Open codebase, architecture, Linear tasks, existing documentation, upstream OpenBot releases and official implementation examples.

Create or update a comprehensive implementation roadmap organized into:

- Phase 1 — Core foundation and reusable building blocks.

- Phase 2 — Working fashion industry MVP.

- Phase 3 — Advanced AI features and business automation.


The objective is to build iPix as an AI-native operating system for fashion brands using native OpenBot capabilities wherever possible.

**Brand → Intelligence → Campaign → Brief → Shoot → Assets → Commerce → Publishing → Analytics → Learning.**

Do not rebuild functionality that OpenBot, CopilotKit, Mastra or existing iPix modules already provide.

## 2. Project environment

- Repository: [https://github.com/amoai-tech/ipix-open](https://github.com/amoai-tech/ipix-open)

- Local repository: `/home/sk/ipix-open/`

- Worktrees: `/home/sk/ipix-open-wt/`

- Documentation: [https://github.com/amoai-tech/ipix-open/tree/main/docs/ipix](https://github.com/amoai-tech/ipix-open/tree/main/docs/ipix)

- Documentation index: [https://github.com/amoai-tech/ipix-open/blob/main/docs/README.md](https://github.com/amoai-tech/ipix-open/blob/main/docs/README.md)

- Linear: [https://linear.app/amo100/view/ipix-open-e511a4531c9d](https://linear.app/amo100/view/ipix-open-e511a4531c9d)


Read AGENTS.md, engineering rules, design system, application guidelines, existing PRDs and implementation roadmaps before proposing changes.

Review existing tasks, merged PRs, open PRs, worktrees and production deployment status.

Do not create duplicate roadmaps or Linear tasks.

## 3. Mandatory official references

Examine the actual source code, configuration, examples, templates and latest release notes.

### OpenBot

- [https://github.com/CopilotKit/OpenBot/tree/main](https://github.com/CopilotKit/OpenBot/tree/main)

- [https://github.com/CopilotKit/OpenBot/releases](https://github.com/CopilotKit/OpenBot/releases)

- [https://github.com/CopilotKit/OpenBot/blob/main/docs/architecture.md](https://github.com/CopilotKit/OpenBot/blob/main/docs/architecture.md)

- [https://github.com/CopilotKit/OpenBot/blob/main/docs/configuration.md](https://github.com/CopilotKit/OpenBot/blob/main/docs/configuration.md)

- [https://github.com/CopilotKit/OpenBot/blob/main/docs/development.md](https://github.com/CopilotKit/OpenBot/blob/main/docs/development.md)

- [https://github.com/CopilotKit/OpenBot/blob/main/docs/deployment.md](https://github.com/CopilotKit/OpenBot/blob/main/docs/deployment.md)

- [https://github.com/CopilotKit/OpenBot/blob/main/docs/agent-frameworks.md](https://github.com/CopilotKit/OpenBot/blob/main/docs/agent-frameworks.md)

- [https://github.com/CopilotKit/OpenBot/tree/main/agent-mastra](https://github.com/CopilotKit/OpenBot/tree/main/agent-mastra)


### Existing examples and templates

- [https://github.com/amoai-tech/ipix-open/tree/main/agent-mastra](https://github.com/amoai-tech/ipix-open/tree/main/agent-mastra)

- [https://github.com/amoai-tech/ipix-open/tree/main/examples/fintech](https://github.com/amoai-tech/ipix-open/tree/main/examples/fintech)

- [https://github.com/CopilotKit/OpenBot/tree/main/examples/business-intelligence](https://github.com/CopilotKit/OpenBot/tree/main/examples/business-intelligence)

- [https://github.com/CopilotKit/CopilotKit/tree/main/examples/integrations/mastra](https://github.com/CopilotKit/CopilotKit/tree/main/examples/integrations/mastra)


Discover additional relevant OpenBot examples from the upstream repository.

### Supporting technologies

- [https://docs.copilotkit.ai/mastra](https://docs.copilotkit.ai/mastra)

- [https://docs.copilotkit.ai/mastra/human-in-the-loop/index](https://docs.copilotkit.ai/mastra/human-in-the-loop/index)

- [https://mastra.ai/docs](https://mastra.ai/docs)

- [https://github.com/mastra-ai/mastra/releases](https://github.com/mastra-ai/mastra/releases)

- [https://docs.ag-ui.com/](https://docs.ag-ui.com/)

- [https://github.com/ag-ui-protocol/ag-ui](https://github.com/ag-ui-protocol/ag-ui)

- [https://supabase.com/docs](https://supabase.com/docs)

- [https://supabase.com/docs/guides/ai](https://supabase.com/docs/guides/ai)

- [https://docs.railway.com/](https://docs.railway.com/)

- [https://cloudinary.com/documentation](https://cloudinary.com/documentation)

- [https://docs.stripe.com/](https://docs.stripe.com/)

- [https://developers.facebook.com/docs/whatsapp/](https://developers.facebook.com/docs/whatsapp/)


Verify the latest upstream release against the actual installed and deployed versions.

Do not assume that features available on upstream main are available in the current iPix release.

Pin implementation references to verified tags or commit SHAs.

## 4. Native-first implementation rules

Use the following priority order for every feature:

1. Existing iPix functionality.

2. Native OpenBot functionality.

3. OpenBot configuration and distribution templates.

4. Installed dependencies and native SDKs.

5. Official OpenBot examples.

6. Official CopilotKit and Mastra examples.

7. Vendor dashboards, CLIs and prebuilt modules.

8. Adapted legacy iPix business logic.

9. Custom implementation only when a verified gap remains.


Classify each proposed implementation:

- REUSE — Use existing functionality unchanged.

- CONFIGURE — Enable or configure native functionality.

- COPY + CLEAN — Copy suitable presentation, pure logic or tests.

- ADAPT — Modify an official example for fashion workflows.

- EXTEND — Add a small missing capability through a supported extension point.

- CUSTOM — Build only when no suitable native solution exists.

- DROP — Remove unnecessary duplication or obsolete approaches.


Never duplicate authentication, memory, agent management, approvals, tool discovery, streaming, storage or workflow orchestration.

Preserve `config/ipix/` as the iPix distribution and retain upstream examples as references.

Distinguish the upstream `agent-mastra/` example from the existing private `services/ipix-planner/` implementation.

## 5. Audit native OpenBot building blocks

Create a feature inventory covering the following areas. Verify which capabilities actually exist in the installed release.

|Building block|iPix real-world application|
|---|---|
|Workspaces and organizations|Separate fashion brands and teams|
|Authentication and permissions|Secure designer, manager and photographer access|
|Conversations and channels|Campaign planning conversations|
|Native bots and agent management|Fashion research and production assistants|
|Agent frameworks|Connect the private Mastra Planner|
|Skills and instructions|Fashion industry expertise|
|Tool discovery and permissions|Find and execute authorized fashion tools|
|MCP integrations|Research and connected business applications|
|Model routing|NVIDIA, OpenAI and other supported providers|
|Planning capabilities|Multi-step campaign and shoot preparation|
|Memory and conversation history|Continue an unfinished campaign|
|Knowledge and learning|Brand guidelines and approved creative knowledge|
|File handling and artifacts|Briefs, moodboards and product references|
|Native interactive UI|Budget cards, schedules and product selections|
|AG-UI streaming|Live progress and tool results|
|A2UI capabilities|Structured interactive fashion interfaces|
|Human approval|Review a shoot before saving|
|Cancellation and recovery|Stop or retry an expensive AI operation|
|Scheduled tasks and automation|Campaign reminders and reporting|
|Browser and research tools|Competitor and fashion trend research|
|Notifications and channels|Team updates and approval reminders|
|Administration and observability|Usage, failures and security monitoring|

Also investigate OpenMuse, OpenDot and other relevant upstream capabilities.

For every feature, identify:

- Whether it is native, experimental, unavailable or already implemented.

- Current iPix status.

- Exact configuration or source files.

- Required setup.

- Official example and reference URL.

- Business value and practical fashion use case.

- Dependencies, security requirements and limitations.

- Recommended implementation phase.

- Verification method.


Do not invent native features or unsupported configuration options.

## 6. Examine existing examples for reuse

### Business Intelligence example

Investigate how to reuse or adapt:

- AI dashboards.

- Data exploration.

- Charts and metrics.

- Interactive filters.

- Structured tool results.

- Business recommendations.

- Reports and summaries.


Fashion example: Analyze campaign performance, identify best-selling swimwear collections and recommend the next campaign.

### Fintech example

Investigate how to reuse or adapt:

- Financial calculations.

- Structured financial cards.

- Budget comparisons.

- Data tables.

- Approval patterns.

- Validated business transactions.


Fashion example: Create a $5,000 shoot budget, compare supplier costs and approve a revised budget.

### Mastra example

Investigate how to reuse or adapt:

- Agent registration.

- Tool definitions and schemas.

- Workflow orchestration.

- Native OpenBot integration.

- AG-UI transport.

- Model routing.

- Tool permissions.

- Run guidance.

- Cancellation and recovery.

- Memory and persistence.


Fashion example: Generate a six-look photoshoot with two models, 24 photographs, three videos and a validated production budget.

For each reusable example, provide the exact source file, function or component, destination file and adaptation instructions.

Do not copy example authentication, fake data, insecure permissions or unnecessary infrastructure into production.

## 7. Phase 1 — Core foundation

Prioritize the smallest secure, reusable foundation required for every iPix feature.

Review and sequence:

1. OpenBot release and deployment stability.

2. Native workspace, authentication and organization management.

3. Supabase identity and tenant isolation.

4. Native agent registration and permissions.

5. Private Mastra Planner integration.

6. NVIDIA and supported model configuration.

7. Native tool discovery and execution.

8. AG-UI streaming and structured tool results.

9. Shared fashion schemas and deterministic calculations.

10. Native interactive component catalog.

11. Human approval and exact revision validation.

12. Secure persistence, retries and duplicate prevention.

13. Observability, error handling and recovery.

14. Authenticated end-to-end testing.


Core success example:

A logged-in fashion brand operator asks the Production Assistant to create a shoot plan. The native OpenBot conversation invokes the private Planner, displays validated results, allows editing and approval, and securely saves the approved revision.

Another organization cannot access that record.

## 8. Phase 2 — Fashion MVP

Build business features using the verified Core building blocks.

Review existing iPix PRDs and prioritize the smallest complete fashion workflow.

|Module|MVP capability|Real-world example|
|---|---|---|
|Brand|Brand profile and guidelines|Define a luxury Colombian swimwear brand|
|Intelligence|Fashion and competitor research|Research resortwear trends|
|Campaign|Campaign objectives and concept|Plan a summer collection launch|
|Brief|Structured creative brief|Generate styling and visual direction|
|Shoot|Schedule, budget and shot list|Plan a Cartagena photoshoot|
|Products|Authorized product references|Select six existing swimwear looks|
|Assets|Upload and organize media|Manage approved campaign photographs|
|Commerce|Product and collection associations|Connect campaign assets to products|
|Publishing|Human-approved content preparation|Prepare Instagram campaign posts|
|Analytics|Essential business metrics|Compare budget and campaign performance|

Prioritize one complete working journey before building additional dashboards, agents or disconnected modules.

Identify which modules should be included in the initial MVP and which should be deferred.

MVP success example:

A fashion brand creates a campaign, generates a brief, prepares a shoot, approves the production budget, organizes resulting assets and prepares approved content for publishing.

All records are linked, persistent and tenant-isolated.

## 9. Phase 3 — Advanced features

Evaluate advanced capabilities only after the relevant Core and MVP dependencies pass.

Consider:

- Specialist fashion agents.

- Multi-agent collaboration through supported native mechanisms.

- Brand knowledge and semantic search using Supabase pgvector.

- Similar product and creative reference discovery.

- Advanced business intelligence dashboards.

- Automated campaign performance analysis.

- AI-generated creative variations.

- Advanced image and video workflows.

- Scheduled research and trend monitoring.

- WhatsApp notifications and approvals.

- Stripe subscriptions and usage billing.

- Commerce provider integrations.

- Human-approved publishing automation.

- Personalized brand learning.

- OpenMuse and OpenDot integrations, if verified and valuable.


For each feature, explain its business value, prerequisites, implementation cost, native reuse opportunities and measurable success criteria.

Do not add new services, databases, queues or agent frameworks without evidence that existing capabilities are insufficient.

## 10. Required implementation specification

For every proposed task, provide:

- Task title and existing Linear issue.

- Priority and implementation phase.

- Business purpose.

- Real-world fashion example.

- Current implementation status.

- Dependencies and blockers.

- Native OpenBot functionality being reused.

- Exact reference URL, commit and source symbol.

- Reuse classification.

- Destination file or function.

- Required configuration and code changes.

- What to reuse and what not to copy.

- Security and approval requirements.

- Focused test commands.

- Expected PASS evidence.

- Stop conditions.

- Success criteria.

- Estimated implementation effort.


Map references to individual implementation steps rather than providing only a general bibliography.

## 11. Security and production requirements

Use native OpenBot identity and supported server-side integration mechanisms.

Use Supabase Auth, server-validated organization membership, RLS and least-privilege access for fashion business records.

Verify:

- Organization A/B isolation.

- Authorized agent and tool execution.

- Validated tool inputs and outputs.

- Accurate deterministic calculations.

- Native streaming and cancellation.

- Conversation persistence.

- Exact approved revision.

- Idempotent save and retry behavior.

- Unauthorized API denial.

- Secure credential management through 1Password.

- Railway deployment health and exact deployed commit.


AI proposes. Humans approve. Servers validate and execute.

Never allow AI to autonomously publish, pay, delete or approve its own actions.

## 12. Required architecture and user journey diagrams

Create valid Mermaid diagrams showing:

1. Overall iPix architecture.

2. Native OpenBot → Mastra → Supabase integration.

3. Core building block dependencies.

4. Complete fashion MVP user journey.

5. Human approval and secure persistence.

6. Advanced feature dependency roadmap.


Clearly distinguish existing functionality from proposed functionality.

## 13. Progress and implementation tracker

Create a dependency-ordered execution table containing:

|Order|Phase|Linear task|Outcome|Reuse source|Status|Progress|Blocker|Next action|
|---|---|---|---|---|---|---|---|---|

Use:

- 🟢 Verified and complete.

- 🟡 In progress.

- 🔴 Blocked or failed.

- ⚪ Not started or not verified.


Distinguish written, tested, merged, deployed and production-verified.

Calculate completion percentages using verified acceptance criteria, not estimates presented as facts.

Identify tasks that can run safely in parallel.

## 14. Efficiency and improvement review

For every major task, ask:

- Can native OpenBot already do this?

- Can configuration replace custom code?

- Can an existing example be adapted?

- Is there an installed SDK or prebuilt component?

- Can existing tests be reused?

- Can this task be simplified or eliminated?

- Is another task already implementing this?

- Does the feature belong in Core, MVP or Advanced?

- What is the cheapest reliable way to verify it?


Recommend the faster, safer approach.

Identify unnecessary infrastructure, duplicate functionality, obsolete tasks and premature advanced features.

## 15. Skills and research tools

Use relevant installed skills and MCP tools:

- Graphify — targeted codebase and dependency analysis.

- GitHub — source, PRs, releases and CI.

- Linear — requirements, progress and dependencies.

- Context7 — version-specific library documentation.

- Firecrawl — official documentation and example research.

- Mastra Docs — agents, workflows and tools.

- CopilotKit documentation — native interactive UI and approvals.

- Supabase — read-only schema, RLS and migration verification.

- Railway — read-only deployment and runtime verification.

- Remote Desktop Commander — local repository inspection.

- 1Password — secure credential access when necessary.


Load only relevant skills. Do not install unnecessary tools.

## 16. Documentation deliverable

Review existing files under `docs/ipix/` before selecting the destination.

Update the existing canonical roadmap if appropriate.

Otherwise, create:

`docs/ipix/core-mvp-advanced-roadmap.md`

Include:

1. Executive summary.

2. Current verified implementation status.

3. Native OpenBot capability inventory.

4. Reuse and adaptation matrix.

5. Architecture diagrams.

6. Core implementation plan.

7. MVP implementation plan.

8. Advanced implementation plan.

9. Dependency-ordered execution tracker.

10. Exact source references and implementation instructions.

11. Security and testing requirements.

12. Production acceptance checklist.

13. Risks, blockers and recommended improvements.


Update the documentation index and cross-reference existing roadmaps.

Do not create competing sources of truth.

## 17. GitHub PR requirements

Create a dedicated documentation worktree from verified origin/main.

Preserve existing work and avoid interfering with active implementation branches.

Create a documentation-only PR with the title:

**iPix — Native OpenBot Core, MVP and Advanced Implementation Roadmap**

The PR description must include:

- Purpose and business value.

- What changed.

- Native OpenBot features and examples being reused.

- Core, MVP and Advanced implementation sequence.

- Real-world fashion examples.

- Architecture and user journey diagrams.

- Dependencies and blockers.

- Documentation verification results.

- Pre-merge checklist.

- Post-merge implementation actions.


Run existing documentation checks, validate Mermaid diagrams, verify reference URLs and run `git diff --check`.

Commit, push and create the PR.

Do not merge without approval.

Do not deploy, change production configuration, apply migrations or implement unrelated application features as part of this documentation PR.

## 18. Final report

Report:

- Documentation created or updated.

- GitHub PR URL.

- Worktree and branch.

- Verified native features.

- Features to reuse, configure, adapt or build.

- Core, MVP and Advanced progress.

- Existing tasks to complete first.

- Duplicate or unnecessary work identified.

- Critical blockers and failure points.

- Test and documentation verification results.

- Recommended next five implementation tasks.


Use plain English, concise tables, real-world fashion examples and exact reference URLs.

The final roadmap must be practical, implementation-ready and based on verified evidence rather than speculative architecture.

## **Recommended implementation structure**

**Phase 1 — Core building blocks**

Build once, reuse everywhere

Identity & security

Native OpenBot

Mastra Planner

AI tools & skills

Interactive UI

Human approval

Data persistence

Testing & recovery

**Phase 2 — Fashion MVP**

Deliver one complete business journey

Brand

Intelligence

Campaign

Creative brief

Shoot planning

Products & assets

Publishing preparation

Analytics

**Phase 3 — Advanced capabilities**

Expand business value and automation

Specialist agents

Brand intelligence

Semantic search

Advanced dashboards

WhatsApp

Stripe billing

Creative automation

Continuous learning

## **Highest-value examples to examine first**

|Reference|Reuse opportunity|Priority|
|---|---|---|
|[Native OpenBot](https://github.com/CopilotKit/OpenBot/tree/main?utm_source=chatgpt.com)|Application platform, agents, tools and conversations|P0|
|[OpenBot configuration](https://github.com/CopilotKit/OpenBot/blob/main/docs/configuration.md?utm_source=chatgpt.com)|Configure instead of developing|P0|
|[Mastra example](https://github.com/CopilotKit/OpenBot/tree/main/agent-mastra?utm_source=chatgpt.com)|Specialist agents and tool execution|P0|
|[Agent frameworks](https://github.com/CopilotKit/OpenBot/blob/main/docs/agent-frameworks.md?utm_source=chatgpt.com)|Native external agent integration|P0|
|[Fintech example](https://github.com/amoai-tech/ipix-open/tree/main/examples/fintech?utm_source=chatgpt.com)|Shoot budgets, calculations and financial interfaces|P1|
|[Business Intelligence example](https://github.com/CopilotKit/OpenBot/tree/main/examples/business-intelligence?utm_source=chatgpt.com)|Fashion analytics and interactive dashboards|P1|
|[Latest releases](https://github.com/CopilotKit/OpenBot/releases?utm_source=chatgpt.com)|Newly available native functionality|P1|

**Key improvement:** Organize development around reusable building blocks rather than independently building every fashion module. For example, one secure approval system should support shoot budgets, campaign briefs, publishing and future commerce operations.

This is a documentation and planning prompt. No repository changes or PR creation have been performed, and the latest upstream capabilities must be verified by the executing agent.
