# Additional iPix coworkers

The canonical roster lives in ../agents.yaml. Files added here are loaded by the
existing tenant loader. Keep the initial roster small. Only add authorized tools
after the corresponding identity and permission checks pass.

`research-desk.yaml` is the Campaign Research Desk (IPI-1602 / IPI-1614). It
researches public swimwear and fashion campaigns and hands a selected direction
to the existing Planner through `ipix-brands/draft_shoot_plan`. Its skills only
declare tool roles; an administrator still grants the research tools and the
iPix brands tools. See `docs/ipix/campaign-research-desk.md`.

Do not add the Mastra Planner here until IPI-1492/1493 prove per-user identity
and tenant isolation. This directory is loaded by the server; it is not an
inactive catalog.
