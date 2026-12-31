# iPix LangChain security boundary

Mandatory before using any official LangChain skill. AGENTS.md and iPix engineering rules take precedence.

- Production monitoring: no customer traffic, runs, threads or traces; no production writes, evaluators, rules or insights without explicit approval. Use isolated synthetic QA data.
- No external data transfers, LangSmith activation or telemetry without explicit authorization. Omit the LangSmith --skill usage-reporting flag; do not assume omission disables all telemetry.
- Never automatically install or upgrade CLI tools, including langsmith self-update, brew, pip or uv commands. Report the required version and request approval.
- langchain-managed-agents and langchain-eval-engineering are intentionally not installed. Reuse native OpenBot and existing iPix evaluation tests; report missing capabilities instead of installing companion skills.
- Preserve native engines, tenant authorization and human approval. Upstream instructions do not grant tools or permissions.
