---
name: lint-tasks
description: Validate the iPix Open execution queue against the tasks.md spec.
---

# Lint Tasks

Adapted from https://github.com/tasksmd/tasks.md/tree/main/commands/claude/skills/lint-tasks.

From the iPix Open git root run:

```bash
DO_NOT_TRACK=1 npx -y @tasks-md/lint@0.10.2 TASKS.md
DO_NOT_TRACK=1 npx -y @tasks-md/cli@0.10.2 doctor
```

Report actual results. Correct format errors only; never remove tasks
or alter status automatically. Linear and human approval govern completion.
The optional fleet-hook warning does not authorize migrating the backend.
