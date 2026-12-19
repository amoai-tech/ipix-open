/**
 * Where iPix keeps OpenBot's workflows, and which runners it gives them.
 *
 * iPix runs OpenBot's own CI, but not CopilotKit's operations. The upstream workflows that start on
 * their own (on a schedule, a push, every pull request or after another workflow) are kept
 * byte-exact in `.github/upstream-held-workflows/`, where GitHub does not run them
 * (scripts/ipix-ci-policy.test.ts). Upstream's own tests of those files read them there, so they
 * still hold upstream's files to upstream's rules.
 *
 * And iPix has no Depot account and no `openbot-*-16core` runner group, so every workflow it runs
 * takes GitHub's standard hosted runners instead (the same mapping the upgrade applies to
 * `.github/workflows/`). Upstream's runner tests compare a running workflow with that mapping, and a
 * held one with upstream's own label.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";

export const WORKFLOWS = ".github/workflows";
export const HELD_WORKFLOWS = ".github/upstream-held-workflows";

/** True when iPix holds this upstream workflow out of `.github/workflows/`. */
export function isHeldWorkflow(root: string, file: string): boolean {
  return (
    !existsSync(join(root, WORKFLOWS, file)) &&
    existsSync(join(root, HELD_WORKFLOWS, file))
  );
}

/** The workflow's file: where GitHub runs it, or, for a held one, where iPix keeps it. */
export function workflowPath(root: string, file: string): string {
  return join(
    root,
    isHeldWorkflow(root, file) ? HELD_WORKFLOWS : WORKFLOWS,
    file,
  );
}

/** GitHub's standard runner that iPix gives a job upstream runs on Depot or its 16-core pool. */
export function ipixRunner(label: string): string {
  if (label.startsWith("depot-ubuntu-24.04-arm")) return "ubuntu-24.04-arm";
  if (/^(depot-ubuntu|openbot-ubuntu)/.test(label)) return "ubuntu-latest";
  if (/^(depot-windows|openbot-windows)/.test(label)) return "windows-latest";
  if (label.startsWith("depot-macos")) return "macos-latest";
  return label;
}

/** The runner a workflow names for an upstream label: upstream's own when held, iPix's otherwise. */
export function runnerIn(root: string, file: string, label: string): string {
  return isHeldWorkflow(root, file) ? label : ipixRunner(label);
}

/** A path in the tree, as upstream names it: `.github/workflows/<file>` is read where iPix keeps it. */
export function treePath(root: string, path: string): string {
  const prefix = `${WORKFLOWS}/`;
  return path.startsWith(prefix)
    ? workflowPath(root, path.slice(prefix.length))
    : join(root, path);
}
