# iPix Open task queue

Linear is authoritative for requirements, dependencies, ownership and Done.
The tasks-claims ref records fleet execution claims when used. TASKS.md is a
generated convenience snapshot, not a second editable backlog or permission gate.

## Advisory rollout

PR #28 was merged. Hard claim enforcement is not approved. An explicit
owner-authorized Linear task may proceed without a queue entry or claim if live
Linear, GitHub PRs, worktrees and available claims show no conflicting work.
Record authorization, scope, checks and the issue-specific worktree in Linear.
If the queue is unavailable and conflicts cannot be ruled out, coordinate
with the owner; do not assume that an unavailable queue is an empty queue.
Stop on active conflicting ownership, unresolved technical dependencies or
missing required approvals. No worker may override another worker's claim.

For workers choosing shared claims:

- Reconcile existing worktrees, PRs and ownership before starting.
- Keep IPI-1512 blocked until its existing plan, ownership, scope and
  dependencies are reconciled.
- Review remote protection against force pushes/deletion separately. Do not
  enable required claim enforcement without an approved review/lease lifecycle.
- The CLI is coordination, not an authorization boundary.
- Install optional hooks only after review; worktrees share hooks.

## Linear synchronization

Run from the configured iPix Open checkout with an authorized local
LINEAR_API_KEY (never print, commit or copy it):

    scripts/ipix-tasks-sync.sh

This uses the native sync CLI and an exact issue UUID + team + unstarted-state
filter. The current allowlist contains IPI-1512 only. It discards raw issue
text and normalizes the upstream uppercase ID to kebab-case. The preview
always remains blocked for coordinator review. No automatic imports, deletion,
Linear mutation or shared-log writes occur. Reconcile against live Linear,
dependencies, existing worktrees/PRs and the current claim before updating the
existing entry via native CLI. Expand the allowlist in a reviewed PR; use
native create for new entries and record the mapping (the create CLI derives
IDs from titles). Never rerun migrate on a populated log.

## Optional claim lifecycle

For workers using the shared queue, use pinned CLI 0.10.2 with DO_NOT_TRACK=1.
Confirm origin is the canonical GitHub repo and that
git ls-remote origin refs/heads/tasks-claims succeeds
with a nonempty result. Offline mutation is not allowed; the native CLI
also supports local-only logs and is not a network authorization gate.
Use list --backend git-native --json to see claims. Use claim ID --as ACTOR
--json and require status claimed with claimId; lost/blocked means stop.
Use a unique actor per session and retain its fencing token. Use heartbeat
ID --as ACTOR --claim TOKEN --json before expiry, after long actions and
before push; verify the live owner/token. Use Task and Task-Claim trailers.
During advisory rollout, the owning worker performs the review handoff
before ending its session. With ID, ACTOR and TOKEN set to its current
task ID, unique session actor and fencing token, run:

    DO_NOT_TRACK=1 npx -y @tasks-md/cli@0.10.2 update "$ID" --backend git-native --as "$ACTOR" --claim "$TOKEN" --blocked review-pending --json

Require exit 0 and JSON status ok, then verify the live remote entry is
blocked for review and still owned by this actor/token. Only then run:

    DO_NOT_TRACK=1 npx -y @tasks-md/cli@0.10.2 unclaim "$ID" --backend git-native --as "$ACTOR" --claim "$TOKEN" --json

Require exit 0 and JSON status ok; verify the shared entry remains blocked
and unclaimed. On failure, stop and report; do not release unblocked work.
For Done, reconcile Linear first; the coordinator explicitly unblocks,
claims and completes with the current token.
For expired claims verify the old worker stopped; preserve its worktree.

## CI and recovery

The claim check is advisory during rollout. Missing claims do not prevent
owner-authorized, non-conflicting work. Keep required CI and security gates
unchanged; do not enable required claim enforcement without separate approval.
A released review claim fails a later enforced check; before enabling
hard enforcement, approve and test a review/merge lease lifecycle that keeps
a valid claim through required checks. A check verifies a point-in-time log,
not a permanent authorization. The snapshot workflow is manual/read-only, with no automatic
compaction or forced ref changes. Render to a temporary file, lint, then
submit a normal snapshot-only PR. Never edit the snapshot for state.
No database, Railway or product runtime changes. To pause queue participation,
coordinate any active claims and preserve the log for audit.
Do not delete the shared ref as rollback.

References (ADAPT):
https://github.com/tasksmd/tasks.md/blob/main/INSTALL.md
https://github.com/tasksmd/tasks.md/blob/main/spec.md#fleet-coordination
https://github.com/tasksmd/tasks.md/blob/main/docs/security/git-native-claims-threat-model.md
https://github.com/tasksmd/tasks.md/blob/main/docs/user-stories/06-issue-tracker-flows-to-agents.md
