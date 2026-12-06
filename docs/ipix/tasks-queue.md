# iPix Open task queue

Linear is authoritative for requirements, dependencies, ownership and Done.
The tasks-claims ref is authoritative for fleet execution claims. TASKS.md
is a generated convenience snapshot, not a second editable backlog.

## Rollout (not yet approved)

- Review and merge IPI-1515 / PR #28 only after exact-head checks and owner approval.
- Review existing agent worktrees and PRs; require all participating agents to
  use the same remote queue. Keep IPI-1512 blocked until its existing plan,
  ownership, scope and dependencies are reconciled.
- Verify the remote ref and configure a dedicated no-force-push/no-delete
  ruleset on tasks-claims. Do not change existing main protection or enforce
  claims for legacy in-flight PRs without a separate owner decision.
- Only after rollout review may the coordinator unblock a reviewed entry.
  The CLI is not an authorization boundary; a hook or advisory check is
  bypassable. Signed actor identity is not guaranteed.
- Install the reviewed lefthook config in a dedicated clone if needed; linked
  worktrees share hooks, so do not install over existing shared hooks blindly.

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

## Claim lifecycle

Use pinned CLI 0.10.2 with DO_NOT_TRACK=1. Confirm origin is the canonical
GitHub repo and that git ls-remote origin refs/heads/tasks-claims succeeds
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

The claim check is advisory until the owner approves the required-check
rollout. A released review claim fails a later enforced check; before enabling
hard enforcement, approve and test a review/merge lease lifecycle that keeps
a valid claim through required checks. A check verifies a point-in-time log,
not a permanent authorization. The snapshot workflow is manual/read-only, with no automatic
compaction or forced ref changes. Render to a temporary file, lint, then
submit a normal snapshot-only PR. Never edit the snapshot for state.
No database, Railway or product runtime changes. To pause, keep all entries
blocked and stop fleet sessions; preserve the log for audit.
Do not delete the shared ref as rollback.

References (ADAPT):
https://github.com/tasksmd/tasks.md/blob/main/INSTALL.md
https://github.com/tasksmd/tasks.md/blob/main/spec.md#fleet-coordination
https://github.com/tasksmd/tasks.md/blob/main/docs/security/git-native-claims-threat-model.md
https://github.com/tasksmd/tasks.md/blob/main/docs/user-stories/06-issue-tracker-flows-to-agents.md
