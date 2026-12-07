---
name: lint-tasks
description: Validate the iPix Open task snapshot and shared claim backend.
disable-model-invocation: true
---

# Lint Tasks

From the iPix Open git root run:

```bash
DO_NOT_TRACK=1 npx -y @tasks-md/lint@0.10.2 TASKS.md
DO_NOT_TRACK=1 npx -y @tasks-md/cli@0.10.2 doctor
```

Report actual results. The snapshot is generated; correct queue state via
reviewed native operations, not automatic edits or removal. See
docs/ipix/tasks-queue.md.
