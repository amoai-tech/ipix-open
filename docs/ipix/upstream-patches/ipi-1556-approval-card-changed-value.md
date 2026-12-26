# IPI-1556: approval card hides the proposed value

Status: PREPARED, NOT APPLIED. app/src is signed upstream code and stays byte-identical to the signed baseline. Applying this needs separate owner approval and a release-provenance strategy.

- Upstream: CopilotKit/OpenBot#4410, open, no fix as of 2026-12-21 (checked upstream main and the issue).
- Version: OpenBot v1.3.1, source commit 78ce2d02235fa42b78590fd6c4cb62bf0f4dfdd5 (same code in v1.2.25 and upstream main). Prepared against iPix main a72c4402b.
- File: app/src/components/approvals/action-details.tsx, the de-duplication in ActionDetails (kept the first row per label, so the current value hid a changed proposed value).
- Patch: ipi-1556-approval-card-changed-value.patch. A row with the same value is still shown once; with a different value both show, as "<label> (now)" and "<label> (new)".
- Regression test: ipi-1556-approval-card-changed-value.test.tsx.txt (copy to app/tests/ to run: bun test app/tests/approval-card-changed-value.test.tsx).
- Evidence, isolated checkout (worktree of main): against the original file the first test fails (the card shows only "Spring lookbook shoot" and "$2,000"); with the patch both tests pass (2 pass, 0 fail) and biome check is clean. Not run: the full app suite, a browser check on staging.
- Removal: delete the patch when upstream fixes #4410 in a release iPix adopts, or when the artifact policy adopts an approved iPix image that carries an equivalent fix.
- Until applied: keep protected writes that use this card disabled.
