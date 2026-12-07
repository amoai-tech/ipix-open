import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  CACHE_WRITERS,
  type Change,
  CI_RULES,
  DESKTOP_RULES,
  type Deps,
  decide,
  decideMainPush,
  isBunTest,
  isCode,
  isDocs,
  isTestFile,
  type PullRequest,
  PYTHON_HARNESSES,
  SHARDS,
  SUITE_RULE,
} from "./ci-changes";
import type { CiRun } from "./release-ci-gate";

const ROOT = join(import.meta.dir, "..");

/** Every check a full CI run passes, by the job names the Actions API reports. */
const ALL_CI = [...CI_RULES, SUITE_RULE].flatMap((rule) => rule.checks);

const PR: PullRequest = {
  labels: [],
  headRef: "fix/a-thing",
  headRepository: "CopilotKit/OpenBot",
  repository: "CopilotKit/OpenBot",
  head: "c3",
  base: "main",
};

/**
 * A pull request's history: `c3` pushed, `c2` and `c1` its earlier pushes, `m0` the main commit it
 * branched from. `changes[sha]` is what changed from that commit to `c3`.
 */
function deps(options: {
  passed: Record<string, string[]>;
  changes: Record<string, string[]>;
  deleted?: string[];
  mentions?: Record<string, string[]>;
  files?: Record<string, string>;
  violations?: string[];
  mergeBase?: string;
}): Deps {
  return {
    ancestors: () => ["c3", "c2", "c1", "m0"],
    passed: (sha) => new Set(options.passed[sha] ?? []),
    mergeBase: (base) => options.mergeBase ?? base,
    diff: (from): Change[] =>
      (options.changes[from] ?? []).map((path) => ({
        path,
        deleted: options.deleted?.includes(path) ?? false,
      })),
    mentions: (paths) => [
      ...new Set(paths.flatMap((path) => options.mentions?.[path] ?? [])),
    ],
    read: (path) => options.files?.[path] ?? "",
    releaseViolations: () => options.violations ?? [],
  };
}

const running = (decision: ReturnType<typeof decide>) =>
  Object.entries(decision.run)
    .filter(([, run]) => run)
    .map(([output]) => output)
    .sort();

test("same-repository upstream upgrade PRs always get full CI and Desktop", () => {
  const pr = {
    ...PR,
    headRef: "upgrade/upstream-123",
    headRepository: "copilotkit/openbot",
  };
  const proof = deps({
    passed: {
      c2: [...ALL_CI, ...DESKTOP_RULES.flatMap((rule) => rule.checks)],
    },
    changes: { c2: ["README.md"] },
  });
  expect(running(decide("ci", pr, proof))).toEqual(
    [...CI_RULES, SUITE_RULE].map((rule) => rule.output).sort(),
  );
  expect(running(decide("desktop", pr, proof))).toEqual(["app", "core"]);
  expect(
    running(
      decide("desktop", { ...pr, headRepository: "another/openbot" }, proof),
    ),
  ).toEqual([]);
  expect(running(decide("desktop", PR, proof))).toEqual([]);
});

describe("what a changed file is", () => {
  test("documents, tests and code, on paths from this tree", () => {
    for (const path of [
      "README.md",
      "CHANGELOG.md",
      "docs/ci.md",
      "docs/release/process.md",
      "desktop/TELEMETRY.md",
      ".claude/skills/openbot-copy/SKILL.md",
      "LICENSE",
    ]) {
      expect(isDocs(path)).toBe(true);
    }
    for (const path of [
      "app/tests/maths-rendering.test.tsx",
      "scripts/release-ci-gate.test.ts",
      "desktop/src/setupLayout.browser.test.ts",
      "agent-mastra/src/receiver.test.ts",
    ]) {
      expect(isBunTest(path)).toBe(true);
      expect(isCode(path)).toBe(false);
    }
    // Node's tests and the harnesses' pytest files are tests, but not the suite's.
    for (const path of [
      "agent-langgraph-ts/src/run.test.ts",
      "agent-crewai/tests/test_provider_boundary.py",
    ]) {
      expect(isBunTest(path)).toBe(false);
      expect(isTestFile(path)).toBe(true);
    }
    for (const path of [
      "app/src/lib/marks.ts",
      "release-policy.json",
      "package.json",
      "bun.lock",
      ".github/workflows/ci.yml",
      "app/tests/preload.ts",
      "app/tests/fixtures/composio-key-apps.json",
      "agent-crewai/src/agent.py",
    ]) {
      expect(isCode(path)).toBe(true);
    }
  });
});

describe("a pull request push", () => {
  test("business schema and tooling changes require isolated Supabase replay", () => {
    for (const path of [
      "supabase/config.toml",
      "supabase/schemas/identity.sql",
      "supabase/migrations/20261207000000_identity.sql",
      "supabase/tests/security.sql",
      "scripts/ipix-supabase-local-smoke.sh",
      ".github/workflows/ci.yml",
    ]) {
      const decision = decide(
        "ci",
        PR,
        deps({ passed: { c2: ALL_CI }, changes: { c2: [path] } }),
      );
      expect(decision.run.ipix_supabase_local).toBe(true);
      if (path.startsWith("supabase/")) {
        expect(decision.run.app_webkit).toBe(false);
        expect(decision.run.desktop_browser).toBe(false);
      }
    }
    const unrelated = decide(
      "ci",
      PR,
      deps({ passed: { c2: ALL_CI }, changes: { c2: ["README.md"] } }),
    );
    expect(unrelated.run.ipix_supabase_local).toBe(false);
  });

  test("Mastra dependency and provider changes require the real runtime test", () => {
    for (const path of [
      "agent-mastra/package.json",
      "agent-mastra/bun.lock",
      "agent-mastra/Dockerfile",
      "agent-mastra/src/mastra/provider-env.ts",
      "shared/model-providers.json",
      "shared/model-providers.ts",
      "shared/listen-port.ts",
      "renovate.json",
      "scripts/ipix-mastra-docker-smoke.sh",
      "scripts/check-ipix-mastra-pins.sh",
    ]) {
      const decision = decide(
        "ci",
        PR,
        deps({ passed: { c2: ALL_CI }, changes: { c2: [path] } }),
      );
      expect(decision.run.ipix_mastra_docker).toBe(true);
    }
  });

  test("unrelated workflow edits do not select Mastra Docker", () => {
    const decision = decide(
      "ci",
      PR,
      deps({
        passed: { c2: ALL_CI },
        changes: { c2: [".github/workflows/desktop.yml"] },
      }),
    );
    expect(decision.run.ipix_mastra_docker).toBe(false);
  });

  test("one test file changed since a green push runs that test and the lint, nothing else", () => {
    const decision = decide(
      "ci",
      PR,
      deps({
        passed: { c2: ALL_CI, m0: ALL_CI },
        changes: { c2: ["app/tests/task-line.test.ts"] },
      }),
    );
    expect(running(decision)).toEqual(["partial", "static"]);
    expect(decision.tests).toEqual(["app/tests/task-line.test.ts"]);
  });

  test("a test fixed after a red push runs only that test when the rest passed there", () => {
    // c2 ran only its changed test and that failed; the suite last passed on c1.
    const others = ALL_CI.filter((name) => !SUITE_RULE.checks.includes(name));
    const decision = decide(
      "ci",
      PR,
      deps({
        passed: { c2: others, c1: ALL_CI },
        changes: {
          c2: ["app/tests/task-line.test.ts"],
          c1: ["app/tests/task-line.test.ts"],
        },
      }),
    );
    expect(running(decision)).toEqual(["partial", "static"]);
    expect(decision.tests).toEqual(["app/tests/task-line.test.ts"]);
  });

  test("a source change since the suite last passed runs the whole suite", () => {
    const decision = decide(
      "ci",
      PR,
      deps({
        passed: {
          c2: ALL_CI.filter((name) => !name.startsWith("tests (")),
          m0: ALL_CI,
        },
        changes: {
          c2: ["app/tests/task-line.test.ts"],
          m0: ["app/src/lib/task-line.ts", "app/tests/task-line.test.ts"],
        },
      }),
    );
    expect(decision.run.suite).toBe(true);
    expect(decision.run.partial).toBe(false);
  });

  test("an app change runs the app's jobs, not the native app, the TypeScript engine or the harnesses", () => {
    const decision = decide(
      "ci",
      PR,
      deps({
        passed: { c2: ALL_CI },
        changes: { c2: ["app/src/lib/marks.ts"] },
      }),
    );
    expect(running(decision)).toEqual([
      "api",
      "app_browser",
      "app_webkit",
      "build",
      "startup",
      "static",
      "suite",
    ]);
  });

  test("a Recorder change runs the code jobs, not the native app, the TypeScript engine or the harnesses", () => {
    const decision = decide(
      "ci",
      PR,
      deps({
        passed: { c2: ALL_CI },
        changes: { c2: ["extension/src/background/offscreen-document.ts"] },
      }),
    );
    expect(running(decision)).toEqual([
      "api",
      "app_browser",
      "app_webkit",
      "build",
      "startup",
      "static",
      "suite",
    ]);
  });

  test("docs only run nothing but the tests that name them", () => {
    const decision = decide(
      "ci",
      PR,
      deps({
        passed: { c2: ALL_CI },
        changes: { c2: ["docs/ci.md", "CHANGELOG.md"] },
        mentions: { "CHANGELOG.md": ["tests/release-policy.test.ts"] },
      }),
    );
    expect(running(decision)).toEqual(["partial"]);
    expect(decision.tests).toEqual(["tests/release-policy.test.ts"]);
  });

  test("a document nothing names runs nothing at all", () => {
    const decision = decide(
      "ci",
      PR,
      deps({ passed: { c2: ALL_CI }, changes: { c2: ["docs/ci.md"] } }),
    );
    expect(running(decision)).toEqual([]);
  });

  test("a job with no commit where it passed runs", () => {
    const decision = decide("ci", PR, deps({ passed: {}, changes: {} }));
    expect(running(decision)).toEqual(
      [...CI_RULES.map((rule) => rule.output), "suite"].sort(),
    );
  });

  test("a skipped job is not a pass: the walk goes on to where it last ran", () => {
    const decision = decide(
      "ci",
      PR,
      deps({
        // c2 skipped the harnesses; they last passed on m0, and the harness changed since.
        passed: {
          c2: ALL_CI.filter((name) => !name.startsWith("python harness (")),
          m0: ALL_CI,
        },
        changes: { c2: [], m0: ["agent-crewai/src/agent.py"] },
      }),
    );
    expect(decision.run.python_harness).toBe(true);
  });

  test("a harness test runs the harnesses, not the suite", () => {
    const decision = decide(
      "ci",
      PR,
      deps({
        passed: { c2: ALL_CI },
        changes: { c2: ["agent-crewai/tests/test_provider_boundary.py"] },
      }),
    );
    expect(running(decision)).toEqual(["python_harness", "static"]);
  });

  test("a TypeScript engine test runs that engine's job, not the suite", () => {
    const decision = decide(
      "ci",
      PR,
      deps({
        passed: { c2: ALL_CI },
        changes: { c2: ["agent-langgraph-ts/src/run.test.ts"] },
      }),
    );
    expect(running(decision)).toEqual(["langgraph_ts", "static"]);
    expect(decision.tests).toEqual([]);
  });

  test("a changed browser test runs in a browser, with WebKit when it asks for it", () => {
    const decision = decide(
      "ci",
      PR,
      deps({
        passed: { c2: ALL_CI },
        changes: {
          c2: [
            "app/tests/maths-rendering.test.tsx",
            "app/tests/composer-dictation-language.test.tsx",
            "desktop/src/setupLayout.browser.test.ts",
          ],
        },
        files: {
          "app/tests/maths-rendering.test.tsx":
            'const asked = process.env.OPENBOT_APP_BROWSER === "1";',
          "app/tests/composer-dictation-language.test.tsx":
            "process.env.OPENBOT_APP_BROWSER; process.env.OPENBOT_APP_ENGINES",
        },
      }),
    );
    expect(running(decision)).toEqual(["partial", "static"]);
    expect(decision.tests).toEqual([]);
    expect(decision.browserTests).toEqual([
      "app/tests/composer-dictation-language.test.tsx",
      "app/tests/maths-rendering.test.tsx",
    ]);
    expect(decision.webkitTests).toEqual([
      "app/tests/composer-dictation-language.test.tsx",
    ]);
    expect(decision.desktopBrowserTests).toEqual([
      "desktop/src/setupLayout.browser.test.ts",
    ]);
  });

  test("browser jobs reuse independent successful baselines", () => {
    const withoutWebkit = ALL_CI.filter(
      (name) => name !== "app (real browser, WebKit)",
    );
    const decision = decide(
      "ci",
      PR,
      deps({
        passed: { c2: withoutWebkit },
        changes: { c2: ["app/tests/task-line.test.ts"] },
      }),
    );
    expect(decision.run.app_browser).toBe(false);
    expect(decision.run.app_webkit).toBe(true);
    expect(decision.run.desktop_browser).toBe(false);
    expect(decision.tests).toEqual(["app/tests/task-line.test.ts"]);
  });

  test("isolated Mastra source does not schedule Python, WebKit or desktop setup", () => {
    const decision = decide(
      "ci",
      PR,
      deps({
        passed: { c2: ALL_CI },
        changes: { c2: ["agent-mastra/src/mastra/index.ts"] },
      }),
    );
    expect(decision.run.python_harness).toBe(false);
    expect(decision.run.app_webkit).toBe(false);
    expect(decision.run.desktop_browser).toBe(false);
    expect(decision.run.suite).toBe(true);
    expect(decision.run.build).toBe(true);
    expect(decision.run.static).toBe(true);
  });

  test("desktop implementation selects setup but not the full WebKit job", () => {
    const decision = decide(
      "ci",
      PR,
      deps({
        passed: { c2: ALL_CI },
        changes: { c2: ["desktop/src/App.tsx"] },
      }),
    );
    expect(decision.run.desktop_browser).toBe(true);
    expect(decision.run.app_webkit).toBe(false);
  });

  test("shared, dependency and unknown code inputs keep browser gates conservative", () => {
    for (const path of [
      "shared/agent-orb.ts",
      "bun.lock",
      "new-runtime/input.ts",
    ]) {
      const decision = decide(
        "ci",
        PR,
        deps({
          passed: { c2: ALL_CI },
          changes: { c2: [path] },
        }),
      );
      expect(decision.run.app_browser, path).toBe(true);
      expect(decision.run.app_webkit, path).toBe(true);
      expect(decision.run.desktop_browser, path).toBe(true);
    }
  });

  test("changed browser tests remain selected even if another full browser gate runs", () => {
    const webkit = "app/tests/service-terms.test.tsx";
    const desktop = "desktop/src/setupLayout.browser.test.ts";
    const decision = decide(
      "ci",
      PR,
      deps({
        passed: {
          c2: ALL_CI.filter((name) => name !== "app (real browser)"),
        },
        changes: { c2: [webkit, desktop] },
        files: { [webkit]: "OPENBOT_APP_BROWSER OPENBOT_APP_ENGINES" },
      }),
    );
    expect(decision.run.app_browser).toBe(true);
    expect(decision.run.app_webkit).toBe(false);
    expect(decision.run.desktop_browser).toBe(false);
    expect(decision.webkitTests).toEqual([webkit]);
    expect(decision.desktopBrowserTests).toEqual([desktop]);
    expect(decision.run.partial).toBe(true);
  });

  test("unlisted browser tests run alongside selected full browser jobs", () => {
    const web = "app/tests/new-fashion.browser.test.ts";
    const desktop = "desktop/src/new-setup.browser.test.ts";
    const files = { [web]: "OPENBOT_APP_BROWSER OPENBOT_APP_ENGINES" };
    const changes = [
      "app/src/new-fashion.ts",
      "desktop/src/new-setup.ts",
      web,
      desktop,
    ];
    for (const passed of [{ c2: ALL_CI }, {}] as Record<string, string[]>[]) {
      const decision = decide(
        "ci",
        PR,
        deps({
          passed,
          changes: { c2: changes, main: changes },
          files,
        }),
      );
      expect(decision.run.app_browser).toBe(true);
      expect(decision.run.app_webkit).toBe(true);
      expect(decision.run.desktop_browser).toBe(true);
      expect(decision.run.partial).toBe(true);
      expect(decision.browserTests).toEqual([web]);
      expect(decision.webkitTests).toEqual([web]);
      expect(decision.desktopBrowserTests).toEqual([desktop]);
    }
  });

  test("full-ci PRs still execute new browser tests outside the fixed lists", () => {
    const web = "app/tests/new-fashion.browser.test.ts";
    const decision = decide(
      "ci",
      { ...PR, labels: ["full-ci"] },
      deps({
        passed: {},
        changes: { main: [web] },
        files: { [web]: "OPENBOT_APP_BROWSER OPENBOT_APP_ENGINES" },
      }),
    );
    expect(decision.run.app_browser).toBe(true);
    expect(decision.run.app_webkit).toBe(true);
    expect(decision.run.partial).toBe(true);
    expect(decision.browserTests).toEqual([web]);
    expect(decision.webkitTests).toEqual([web]);
  });

  test("fallback selects only changes since the merge base", () => {
    const web = "app/tests/new-fashion.browser.test.ts";
    const unrelated = "app/tests/base-only.browser.test.ts";
    for (const labels of [[], ["full-ci"]]) {
      const decision = decide(
        "ci",
        { ...PR, labels },
        deps({
          passed: {},
          mergeBase: "m0",
          changes: { main: [web, unrelated], m0: [web] },
        }),
      );
      expect(decision.browserTests).toEqual([web]);
    }
  });

  test("unsafe fallback paths fail without reading or emitting candidates", () => {
    const proof = deps({
      passed: {},
      changes: { main: ["app/tests/unsafe\n.browser.test.ts"] },
    });
    proof.mentions = () => {
      throw new Error("unexpected mentions");
    };
    proof.read = () => {
      throw new Error("unexpected read");
    };
    for (const labels of [[], ["full-ci"]]) {
      expect(() => decide("ci", { ...PR, labels }, proof)).toThrow(
        "Cannot safely select changed browser tests",
      );
    }
  });

  test("fallback preserves the original Git failure", () => {
    for (const operation of ["mergeBase", "diff"] as const) {
      const proof = deps({ passed: {}, changes: {} });
      const cause = new Error(`git ${operation} failed`);
      proof[operation] = () => {
        throw cause;
      };
      expect(() => decide("ci", PR, proof)).toThrow(cause.message);
    }
  });

  test("unknown agent implementations retain desktop setup coverage", () => {
    const decision = decide(
      "ci",
      PR,
      deps({
        passed: { c2: ALL_CI },
        changes: { c2: ["agent-future/src/index.ts"] },
      }),
    );
    expect(decision.run.desktop_browser).toBe(true);
    expect(decision.run.app_webkit).toBe(true);
    expect(decision.run.python_harness).toBe(true);
  });

  test("Python and shared harness changes still select Python regressions", () => {
    for (const path of [
      "agent-crewai/src/agent.py",
      "agent-new/src/agent.py",
      "shared/harnesses.json",
    ]) {
      const decision = decide(
        "ci",
        PR,
        deps({
          passed: { c2: ALL_CI },
          changes: { c2: [path] },
        }),
      );
      expect(decision.run.python_harness, path).toBe(true);
    }
  });

  test("a deleted test is not run, a test that names it is", () => {
    const decision = decide(
      "ci",
      PR,
      deps({
        passed: { c2: ALL_CI },
        changes: { c2: ["tests/old.test.ts"] },
        deleted: ["tests/old.test.ts"],
        mentions: { "tests/old.test.ts": ["scripts/test-floor.test.ts"] },
      }),
    );
    expect(decision.tests).toEqual(["scripts/test-floor.test.ts"]);
  });

  test("a change to CI itself runs every job", () => {
    const decision = decide(
      "ci",
      PR,
      deps({
        passed: { c2: ALL_CI },
        changes: { c2: [".github/workflows/ci.yml"] },
      }),
    );
    expect(running(decision)).toEqual(
      [...CI_RULES.map((rule) => rule.output), "suite"].sort(),
    );
  });

  test("a path with a control character runs the job rather than being reasoned about", () => {
    const decision = decide(
      "ci",
      PR,
      deps({ passed: { c2: ALL_CI }, changes: { c2: ["docs/a\nb.md"] } }),
    );
    expect(decision.run.static).toBe(true);
    expect(decision.run.suite).toBe(true);
  });
});

describe("manual Workbench changes", () => {
  const passed = {
    c2: [...ALL_CI, ...DESKTOP_RULES.flatMap((rule) => rule.checks)],
  };
  test("Workbench-only changes and fixture unit tests schedule no production jobs or partial tests", () => {
    for (const path of [
      "app/workbench/frameBoot.ts",
      "desktop/workbench/Workbench.tsx",
      "app/workbench/session.test.ts",
      "desktop/workbench/motion.browser.test.ts",
      "app/vite.workbench.config.ts",
      "desktop/vite.workbench.config.ts",
      "desktop/src/fakeNative/control.test.ts",
    ]) {
      for (const workflow of ["ci", "desktop"] as const) {
        const decision = decide(
          workflow,
          PR,
          deps({
            passed,
            changes: { c2: [path] },
            mentions: { [path]: ["tests/production.test.ts"] },
          }),
        );
        expect({ path, workflow, running: running(decision) }).toEqual({
          path,
          workflow,
          running: [],
        });
        expect([
          ...decision.tests,
          ...decision.browserTests,
          ...decision.desktopBrowserTests,
        ]).toEqual([]);
      }
    }
  });
  test("mentioned manual tests stay out of changed-file jobs while production tests remain", () => {
    const decision = decide(
      "ci",
      PR,
      deps({
        passed,
        changes: { c2: ["docs/a-guide.md"] },
        mentions: {
          "docs/a-guide.md": [
            "app/workbench/session.test.ts",
            "desktop/workbench/motion.browser.test.ts",
            "desktop/src/fakeNative/control.test.ts",
            "tests/production.test.ts",
          ],
        },
      }),
    );
    expect(decision.tests).toEqual(["tests/production.test.ts"]);
    expect(decision.browserTests).toEqual([]);
    expect(decision.desktopBrowserTests).toEqual([]);
  });
  test("real app, native, shared, dependency and production-fixture changes still require checks", () => {
    for (const path of [
      "app/src/main.tsx",
      "desktop/src/App.tsx",
      "desktop/src-tauri/src/main.rs",
      "shared/app-storage-keys.ts",
      "app/package.json",
      "bun.lock",
      "desktop/src/fakeNative/states.ts",
    ]) {
      const decision = decide(
        "ci",
        PR,
        deps({ passed, changes: { c2: [path] } }),
      );
      expect({
        path,
        suite: decision.run.suite,
        browser: decision.run.app_browser,
        build: decision.run.build,
      }).toEqual({ path, suite: true, browser: true, build: true });
    }
    for (const path of [
      "desktop/src/App.tsx",
      "desktop/src-tauri/src/main.rs",
      "package.json",
    ]) {
      const decision = decide(
        "desktop",
        PR,
        deps({ passed, changes: { c2: [path] } }),
      );
      expect({ path, build: decision.run.app }).toEqual({ path, build: true });
    }
  });
});

describe("everything runs", () => {
  test("on any event but a pull request: main, the release's call, a schedule", () => {
    const decision = decide("ci", undefined, deps({ passed: {}, changes: {} }));
    expect(running(decision)).toEqual(
      [...CI_RULES.map((rule) => rule.output), "suite"].sort(),
    );
  });

  test("on a pull request labelled full-ci, even with nothing changed", () => {
    const decision = decide(
      "ci",
      { ...PR, labels: ["full-ci"] },
      deps({ passed: { c3: ALL_CI }, changes: { c3: [] } }),
    );
    expect(decision.run.suite).toBe(true);
    expect(decision.run.static).toBe(true);
  });
});

describe("main's run of a push", () => {
  const SHA = "cad6dc08eb158054ed3fc37c0aa7b9d0cb3dc4eb";
  const REPOSITORY = "CopilotKit/OpenBot";
  /** CI's runs at a commit, as the Actions API lists them; the merge queue's by default. */
  const ciRun = (overrides: Partial<CiRun> = {}): CiRun => ({
    id: 46561913641,
    html_url: "https://github.com/CopilotKit/OpenBot/actions/runs/46561913641",
    path: ".github/workflows/ci.yml",
    event: "merge_group",
    head_branch:
      "gh-readonly-queue/main/pr-2581-bff854d1ab9cc25580bd3efa3308a7f954069c5c",
    head_sha: SHA,
    status: "completed",
    conclusion: "success",
    head_repository: { full_name: REPOSITORY },
    ...overrides,
  });
  const everyJob = [...CI_RULES.map((rule) => rule.output), "suite"].sort();

  test("a commit the merge queue passed runs none of the checks again, and names the queue's run", () => {
    const decision = decideMainPush([ciRun()], SHA, REPOSITORY, [
      "app/src/lib/marks.ts",
    ]);
    expect(running(decision)).toEqual([]);
    expect(decision.queueRun?.html_url).toBe(
      "https://github.com/CopilotKit/OpenBot/actions/runs/46561913641",
    );
    expect(decision.reasons[0]).toContain(
      "Tested in the merge queue: https://github.com/CopilotKit/OpenBot/actions/runs/46561913641",
    );
  });

  test("a commit whose queue run failed, was cancelled or is still going runs everything", () => {
    for (const run of [
      ciRun({ conclusion: "failure" }),
      ciRun({ conclusion: "cancelled" }),
      ciRun({ status: "in_progress", conclusion: null }),
    ]) {
      const decision = decideMainPush([run], SHA, REPOSITORY, []);
      expect(running(decision)).toEqual(everyJob);
      expect(decision.queueRun).toBeUndefined();
    }
  });

  test("a commit the queue never tested (an admin's merge, a direct push) runs everything", () => {
    for (const runs of [
      [],
      // main's own run, a queue run of another commit or of another branch's queue: none stands in.
      [ciRun({ event: "push", head_branch: "main" })],
      [ciRun({ head_sha: "b".repeat(40) })],
      [ciRun({ head_branch: "gh-readonly-queue/release/1.2/pr-7-abc" })],
      [ciRun({ head_repository: { full_name: "someone/OpenBot" } })],
      [ciRun({ path: ".github/workflows/desktop.yml" })],
    ]) {
      const decision = decideMainPush(runs, SHA, REPOSITORY, []);
      expect(running(decision)).toEqual(everyJob);
      expect(decision.queueRun).toBeUndefined();
    }
  });

  test("a queue-tested push still runs the jobs whose cache key it changed", () => {
    expect(
      running(
        decideMainPush([ciRun()], SHA, REPOSITORY, [
          "mobile/package-lock.json",
        ]),
      ),
    ).toEqual(["mobile"]);
    expect(
      running(
        decideMainPush([ciRun()], SHA, REPOSITORY, [
          "agent-crewai/requirements.txt",
        ]),
      ),
    ).toEqual(["python_harness"]);
    // Files it could not read run every job that writes a cache, never a check it can skip less.
    expect(
      running(decideMainPush([ciRun()], SHA, REPOSITORY, undefined)),
    ).toEqual(["mobile", "python_harness", "startup"]);
  });

  test("ci.yml: every job that writes an Actions cache is one main keeps when it skips", () => {
    // A cache written by a merge group is read only by its own ref, gone once it merges, so main
    // writes them. `changes` writes Bun's on Linux itself, and `component dockerfile` the images'.
    const parsed = Bun.YAML.parse(
      readFileSync(join(ROOT, ".github/workflows/ci.yml"), "utf8"),
    ) as {
      jobs: Record<
        string,
        {
          if?: string;
          "runs-on"?: string;
          strategy?: { matrix?: { os?: string[] | string } };
          steps?: { uses?: string; with?: Record<string, unknown> }[];
        }
      >;
    };
    const keptBy = new Map(
      CACHE_WRITERS.map((writer) => [writer.output, writer]),
    );
    for (const [id, job] of Object.entries(parsed.jobs)) {
      if (id === "changes" || !job.if?.includes("needs.changes.outputs."))
        continue;
      const output = /needs\.changes\.outputs\.(\w+)/.exec(job.if)?.[1] ?? "";
      const osMatrix = job.strategy?.matrix?.os;
      // The fork's startup matrix is a known workflow input expression, not an array.
      // Its opt-in macOS branch still writes the cache, so it must be covered.
      if (typeof osMatrix === "string") {
        expect(id).toBe("startup");
        expect(osMatrix).toBe(
          `\${{ fromJSON(inputs.cross_platform_startup == true && '["ubuntu-latest","macos-latest","windows-latest"]' || '["ubuntu-latest"]') }}`,
        );
      }
      const hasMacOS =
        typeof osMatrix === "string"
          ? true
          : (osMatrix ?? []).some((os) => os.startsWith("macos"));
      for (const step of job.steps ?? []) {
        const caches =
          (step.uses?.startsWith("actions/setup-") &&
            typeof step.with?.cache === "string") ||
          (step.uses?.startsWith("oven-sh/setup-bun") &&
            step.with?.["no-cache"] !== true &&
            hasMacOS);
        if (caches) {
          expect({ id, kept: keptBy.has(output) }).toEqual({ id, kept: true });
        }
      }
    }
  });
});

describe("a release PR", () => {
  // Release v1.1.2 (#1905): what Create release PR wrote.
  const RELEASE: PullRequest = {
    ...PR,
    labels: ["release"],
    headRef: "release/publish/v1.1.2",
  };
  const RELEASE_FILES = [
    "CHANGELOG.md",
    "backend-images.env",
    "desktop/src-tauri/Cargo.lock",
    "desktop/src-tauri/Cargo.toml",
    "package.json",
  ];
  const RELEASE_TESTS = [
    "scripts/release-ci-gate.test.ts",
    "tests/release-policy.test.ts",
  ];

  test("of only the release files runs the lint and the tests that read them", () => {
    const decision = decide(
      "ci",
      RELEASE,
      deps({
        passed: {},
        changes: { m0: RELEASE_FILES },
        mentions: {
          "CHANGELOG.md": RELEASE_TESTS,
          "release-policy.json": ["tests/release-policy.test.ts"],
        },
      }),
    );
    expect(running(decision)).toEqual(["partial", "static"]);
    expect(decision.tests).toEqual(RELEASE_TESTS);
  });

  test("builds no Desktop app", () => {
    const decision = decide(
      "desktop",
      RELEASE,
      deps({ passed: {}, changes: {} }),
    );
    expect(running(decision)).toEqual([]);
  });

  test("that changes more than the release files is checked like any pull request", () => {
    const decision = decide(
      "ci",
      RELEASE,
      deps({
        passed: {},
        changes: {},
        violations: ["app/src/lib/marks.ts is not a release file"],
      }),
    );
    expect(decision.run.suite).toBe(true);
    expect(decision.run.build).toBe(true);
  });

  test("from a fork, or unlabelled, is not one", () => {
    for (const pr of [
      { ...RELEASE, headRepository: "someone/OpenBot" },
      { ...RELEASE, labels: [] },
      { ...RELEASE, headRef: "release/publish/latest" },
    ]) {
      const decision = decide("ci", pr, deps({ passed: {}, changes: {} }));
      expect(decision.run.suite).toBe(true);
    }
  });
});

describe("the Desktop workflow", () => {
  const ALL_DESKTOP = DESKTOP_RULES.flatMap((rule) => rule.checks);

  test("a setup window test alone builds no app; a Rust change builds and lints", () => {
    const testOnly = decide(
      "desktop",
      PR,
      deps({
        passed: { c2: ALL_DESKTOP },
        changes: { c2: ["desktop/src/App.test.tsx"] },
      }),
    );
    expect(running(testOnly)).toEqual([]);
    const rust = decide(
      "desktop",
      PR,
      deps({
        passed: { c2: ALL_DESKTOP },
        changes: { c2: ["desktop/src-tauri/src/harness.rs"] },
      }),
    );
    expect(running(rust)).toEqual(["app", "core"]);
  });
});

/** A GitHub Actions expression, written so the linter does not read it as a template literal. */
const expression = (value: string) => ["$", "{{ ", value, " }}"].join("");

/** The job names a workflow's runs report, with the two matrix forms ci.yml uses expanded. */
function jobNames(workflow: string): string[] {
  const parsed = Bun.YAML.parse(
    readFileSync(join(ROOT, ".github/workflows", workflow), "utf8"),
  ) as {
    jobs: Record<
      string,
      {
        name?: string;
        uses?: string;
        strategy?: { matrix?: Record<string, unknown[] | string> };
      }
    >;
  };
  const names: string[] = [];
  for (const [id, job] of Object.entries(parsed.jobs)) {
    const name = job.name ?? id;
    const matrix = job.strategy?.matrix ?? {};
    const [key, values] = Object.entries(matrix)[0] ?? [];
    if (!key || !name.includes("${{")) {
      names.push(name);
      continue;
    }
    const defaultValues =
      values === expression("fromJSON(needs.component-list.outputs.components)")
        ? JSON.parse(
            readFileSync(join(ROOT, ".github/published-images.json"), "utf8"),
          )
        : typeof values === "string"
          ? JSON.parse(values.match(/\|\| '([^']+)'\) \}\}$/)?.[1] ?? "null")
          : values;
    expect(Array.isArray(defaultValues), name).toBe(true);
    for (const value of defaultValues as unknown[]) {
      names.push(
        name
          .replace(expression(`matrix.${key}`), String(value))
          .replace(
            expression("strategy.job-total"),
            String(defaultValues.length),
          ),
      );
    }
  }
  return names;
}

describe("the rules name the jobs the workflows run", () => {
  test("ci.yml: every check a rule waits on is a job, and the shards are the matrix's", () => {
    const names = jobNames("ci.yml");
    for (const check of ALL_CI) expect(names).toContain(check);
    expect(
      names.filter((name) => name.startsWith("tests (shard")),
    ).toHaveLength(SHARDS);
  });

  test("ci.yml: the harness matrix is every harness with tests, and the rule waits on each", () => {
    const names = jobNames("ci.yml");
    const withTests = readdirSync(ROOT)
      .filter(
        (dir) =>
          dir.startsWith("agent-") &&
          existsSync(join(ROOT, dir, "requirements-test.txt")),
      )
      .sort();
    expect([...PYTHON_HARNESSES].sort()).toEqual(withTests);
    expect(names.filter((name) => name.startsWith("python harness ("))).toEqual(
      PYTHON_HARNESSES.map((harness) => `python harness (${harness})`),
    );
  });

  test("ci.yml: all selected outputs are wired to the required verify job", () => {
    const parsed = Bun.YAML.parse(
      readFileSync(join(ROOT, ".github/workflows/ci.yml"), "utf8"),
    ) as {
      jobs: Record<
        string,
        {
          if?: string;
          needs?: string[];
          outputs?: Record<string, string>;
          steps?: { run?: string; env?: Record<string, string> }[];
        }
      >;
    };
    expect(Array.isArray(parsed.jobs.verify?.needs)).toBe(true);
    for (const [job, output] of [
      ["app-browser", "app_browser"],
      ["app-browser-webkit", "app_webkit"],
      ["app-browser-desktop", "desktop_browser"],
      ["changed-tests", "partial"],
    ]) {
      expect(parsed.jobs.changes?.outputs?.[output]).toBe(
        expression(`steps.decide.outputs.${output}`),
      );
      expect(parsed.jobs[job]?.if).toBe(
        `needs.changes.outputs.${output} == 'true'`,
      );
      expect(parsed.jobs.verify?.needs).toContain(job);
    }
    expect(parsed.jobs.verify?.if).toBe("always()");
    const verifyStep = parsed.jobs.verify?.steps?.find((step) => step.run);
    const verify = verifyStep?.run;
    const plans = [
      ["STATIC_PLAN", "STATIC_RESULT", "static", "static"],
      ["API_PLAN", "API_RESULT", "api", "api"],
      ["MOBILE_PLAN", "MOBILE_RESULT", "mobile", "mobile"],
      ["SUITE_PLAN", "SUITE_RESULT", "suite", "test"],
      ["SUITE_TOTAL_PLAN", "SUITE_TOTAL_RESULT", "suite", "test-total"],
      ["STARTUP_PLAN", "STARTUP_RESULT", "startup", "startup"],
      ["LANGGRAPH_PLAN", "LANGGRAPH_RESULT", "langgraph_ts", "langgraph-ts"],
      ["PYTHON_PLAN", "PYTHON_RESULT", "python_harness", "python-harness"],
      [
        "PYTHON_COMPOSE_PLAN",
        "PYTHON_COMPOSE_RESULT",
        "python_harness",
        "python-harness-compose",
      ],
      ["BUILD_PLAN", "BUILD_RESULT", "build", "build"],
      ["CHROMIUM_PLAN", "CHROMIUM_RESULT", "app_browser", "app-browser"],
      ["WEBKIT_PLAN", "WEBKIT_RESULT", "app_webkit", "app-browser-webkit"],
      [
        "DESKTOP_PLAN",
        "DESKTOP_RESULT",
        "desktop_browser",
        "app-browser-desktop",
      ],
      ["PARTIAL_PLAN", "PARTIAL_RESULT", "partial", "changed-tests"],
      [
        "MASTRA_SELECTED",
        "MASTRA_RESULT",
        "ipix_mastra_docker",
        "ipix-mastra-docker",
      ],
      [
        "SUPABASE_SELECTED",
        "SUPABASE_RESULT",
        "ipix_supabase_local",
        "ipix-supabase-local",
      ],
    ];
    expect(new Set(plans.map(([, , output]) => output))).toEqual(
      new Set(
        [...CI_RULES, SUITE_RULE].map((rule) => rule.output).concat("partial"),
      ),
    );
    for (const [plan, result, output, job] of plans) {
      expect(verifyStep?.env?.[plan]).toBe(
        expression(`needs.changes.outputs.${output}`),
      );
      expect(verifyStep?.env?.[result]).toBe(expression(`needs.${job}.result`));
      expect(parsed.jobs.verify?.needs).toContain(job);
      expect(parsed.jobs.changes?.outputs?.[output]).toBe(
        expression(`steps.decide.outputs.${output}`),
      );
    }
    expect(new Set(parsed.jobs.verify?.needs)).toEqual(
      new Set(Object.keys(parsed.jobs).filter((job) => job !== "verify")),
    );

    if (!verify) throw new Error("Missing verify script");
    const run = (overrides: Record<string, string>) =>
      Bun.spawnSync(["bash", "-c", verify], {
        env: {
          ...process.env,
          RESULTS: "success skipped",
          CHANGES: "success",
          RELEASE_PIN_REQUIRED: "false",
          RELEASE_PIN: "skipped",
          QUEUE_RUN: "",
          IPIX_MCP_RESULT: "success",
          MASTRA_SELECTED: "false",
          MASTRA_RESULT: "skipped",
          SUPABASE_SELECTED: "false",
          SUPABASE_RESULT: "skipped",
          STATIC_PLAN: "false",
          STATIC_RESULT: "skipped",
          API_PLAN: "false",
          API_RESULT: "skipped",
          MOBILE_PLAN: "false",
          MOBILE_RESULT: "skipped",
          SUITE_PLAN: "false",
          SUITE_RESULT: "skipped",
          SUITE_TOTAL_PLAN: "false",
          SUITE_TOTAL_RESULT: "skipped",
          STARTUP_PLAN: "false",
          STARTUP_RESULT: "skipped",
          LANGGRAPH_PLAN: "false",
          LANGGRAPH_RESULT: "skipped",
          PYTHON_PLAN: "false",
          PYTHON_RESULT: "skipped",
          PYTHON_COMPOSE_PLAN: "false",
          PYTHON_COMPOSE_RESULT: "skipped",
          BUILD_PLAN: "false",
          BUILD_RESULT: "skipped",
          COMPONENT_PLAN: "false",
          COMPONENT_LIST_RESULT: "skipped",
          COMPONENT_DOCKER_RESULT: "skipped",
          CHROMIUM_PLAN: "true",
          CHROMIUM_RESULT: "success",
          WEBKIT_PLAN: "false",
          WEBKIT_RESULT: "skipped",
          DESKTOP_PLAN: "false",
          DESKTOP_RESULT: "skipped",
          PARTIAL_PLAN: "false",
          PARTIAL_RESULT: "skipped",
          ...overrides,
        },
        stdout: "pipe",
        stderr: "pipe",
      }).exitCode;
    expect(verifyStep?.env?.IPIX_MCP_RESULT).toBe(
      expression("needs.ipix-mcp.result"),
    );
    expect(parsed.jobs.verify?.needs).toContain("ipix-mcp");
    expect(run({})).toBe(0);
    for (const result of ["failure", "cancelled", "skipped", ""]) {
      expect(run({ IPIX_MCP_RESULT: result })).not.toBe(0);
    }
    expect(run({ WEBKIT_PLAN: "true" })).not.toBe(0);
    expect(run({ DESKTOP_PLAN: "true" })).not.toBe(0);
    expect(run({ CHROMIUM_RESULT: "skipped" })).not.toBe(0);
    expect(run({ WEBKIT_PLAN: "" })).not.toBe(0);
    expect(run({ PARTIAL_PLAN: "true" })).not.toBe(0);
    expect(run({ PARTIAL_PLAN: "" })).not.toBe(0);
    expect(run({ PARTIAL_PLAN: "true", PARTIAL_RESULT: "success" })).toBe(0);
    for (const [plan, result] of [
      ["STATIC_PLAN", "STATIC_RESULT"],
      ["API_PLAN", "API_RESULT"],
      ["MOBILE_PLAN", "MOBILE_RESULT"],
      ["SUITE_PLAN", "SUITE_RESULT"],
      ["SUITE_TOTAL_PLAN", "SUITE_TOTAL_RESULT"],
      ["STARTUP_PLAN", "STARTUP_RESULT"],
      ["LANGGRAPH_PLAN", "LANGGRAPH_RESULT"],
      ["PYTHON_PLAN", "PYTHON_RESULT"],
      ["PYTHON_COMPOSE_PLAN", "PYTHON_COMPOSE_RESULT"],
      ["BUILD_PLAN", "BUILD_RESULT"],
      ["MASTRA_SELECTED", "MASTRA_RESULT"],
      ["SUPABASE_SELECTED", "SUPABASE_RESULT"],
      ["COMPONENT_PLAN", "COMPONENT_LIST_RESULT"],
      ["COMPONENT_PLAN", "COMPONENT_DOCKER_RESULT"],
    ]) {
      expect(run({ [plan]: "true", [result]: "skipped" })).not.toBe(0);
      expect(run({ [plan]: "", [result]: "success" })).not.toBe(0);
      expect(run({ [plan]: "true", [result]: "failure" })).not.toBe(0);
      expect(run({ [plan]: "true", [result]: "cancelled" })).not.toBe(0);
    }
    expect(
      run({
        COMPONENT_PLAN: "true",
        COMPONENT_LIST_RESULT: "success",
        COMPONENT_DOCKER_RESULT: "success",
      }),
    ).toBe(0);
    expect(
      run(
        Object.fromEntries(
          plans.flatMap(([plan, result]) => [
            [plan, "true"],
            [result, "success"],
          ]),
        ),
      ),
    ).toBe(0);
    expect(
      run({ RELEASE_PIN_REQUIRED: "true", RELEASE_PIN: "skipped" }),
    ).not.toBe(0);
    expect(run({ CHANGES: "failure" })).not.toBe(0);
    expect(run({ RESULTS: "success failure" })).not.toBe(0);
    expect(run({ RESULTS: "success cancelled" })).not.toBe(0);
  });

  test("ci.yml: each real-browser job's Playwright image is the playwright-core the root pins", () => {
    // The image's browsers are the builds of its own Playwright version, and playwright-core
    // launches only its own builds, so a bump of one without the other fails the job.
    const parsed = Bun.YAML.parse(
      readFileSync(join(ROOT, ".github/workflows/ci.yml"), "utf8"),
    ) as { jobs: Record<string, { env?: Record<string, string> }> };
    const root = JSON.parse(
      readFileSync(join(ROOT, "package.json"), "utf8"),
    ) as { dependencies?: Record<string, string> };
    const version = root.dependencies?.["playwright-core"];
    expect(version).toMatch(/^\d+\.\d+\.\d+$/);
    for (const job of [
      "app-browser",
      "app-browser-webkit",
      "app-browser-desktop",
    ]) {
      expect(parsed.jobs[job]?.env?.PLAYWRIGHT_IMAGE ?? "").toMatch(
        new RegExp(
          `^mcr\\.microsoft\\.com/playwright:v${version?.replaceAll(".", "\\.")}-noble@sha256:[0-9a-f]{64}$`,
        ),
      );
    }
  });

  test("ci.yml: runs for main's merge queue, where `verify` is the check it waits on", () => {
    // main merges through a merge queue, which waits for `verify` on each merge group. Without the
    // merge_group trigger no run reports it there, and every queued pull request waits until the
    // queue's timeout removes it.
    const parsed = Bun.YAML.parse(
      readFileSync(join(ROOT, ".github/workflows/ci.yml"), "utf8"),
    ) as {
      on: Record<string, unknown>;
      jobs: Record<string, { name?: string; if?: string }>;
    };
    expect(Object.keys(parsed.on)).toContain("merge_group");
    expect(parsed.jobs.verify?.name).toBe("verify");
    expect(parsed.jobs.verify?.if).toBe("always()");
  });

  test("ci.yml: every download from github.com is retried on any error", () => {
    // github.com's release downloads answered some runs HTTP 618 on 30 November. curl's plain
    // --retry counts only a few status codes as transient, so it failed the job at once, and in
    // the merge queue a failed run removes every pull request in its group.
    const parsed = Bun.YAML.parse(
      readFileSync(join(ROOT, ".github/workflows/ci.yml"), "utf8"),
    ) as { jobs: Record<string, { steps?: { run?: string }[] }> };
    const downloads = Object.values(parsed.jobs)
      .flatMap((job) => job.steps ?? [])
      .flatMap((step) => (step.run ?? "").split("\n"))
      .filter((line) => /\bcurl\b.*https:\/\/github\.com\//.test(line));
    expect(downloads.length).toBeGreaterThan(0);
    for (const line of downloads)
      expect(line).toMatch(/--retry \d+ --retry-all-errors/);
  });

  test("ci.yml: browser lists run in parallel except the isolated latency/layout regressions", () => {
    // The WebKit job began with one file and no --parallel. Files were added to its list, and as
    // steps of their own, until it ran 30 files in two engines one after another: 35 minutes, the
    // whole length of a run. A run narrowed to some of a file's tests (-t) is the one exception.
    const parsed = Bun.YAML.parse(
      readFileSync(join(ROOT, ".github/workflows/ci.yml"), "utf8"),
    ) as { jobs: Record<string, { steps?: { run?: string }[] }> };
    for (const job of [
      "app-browser",
      "app-browser-webkit",
      "app-browser-desktop",
    ]) {
      const lists = (parsed.jobs[job]?.steps ?? [])
        .map((step) => step.run ?? "")
        .filter((run) => /\bbun test\b/.test(run) && !/\s-t\s/.test(run));
      const isolated = [
        "app/tests/first-message-thinking.test.tsx",
        "app/tests/conversation-reply-toolbar-layout.test.tsx",
      ];
      if (job === "app-browser-webkit") {
        expect(lists).toHaveLength(2);
        const serial = lists.shift() ?? "";
        expect(serial).not.toContain("--parallel");
        expect(serial.match(/\S+\.test\.tsx?\b/g)?.sort()).toEqual(
          isolated.sort(),
        );
        for (const file of isolated) expect(lists[0]).not.toContain(file);
      }
      expect({ job, steps: lists.length }).toEqual({ job, steps: 1 });
      const files = lists[0]?.match(/\S+\.test\.tsx?\b/g) ?? [];
      if (files.length > 1) {
        expect({
          job,
          parallel: /\bbun test --parallel\b/.test(lists[0] ?? ""),
        }).toEqual({
          job,
          parallel: true,
        });
      }
    }
  });

  test("ci.yml: remaining WebKit steps run after failure but not cancellation", () => {
    const parsed = Bun.YAML.parse(
      readFileSync(join(ROOT, ".github/workflows/ci.yml"), "utf8"),
    ) as {
      jobs: Record<
        string,
        {
          steps?: {
            id?: string;
            run?: string;
            if?: string;
            "continue-on-error"?: boolean;
          }[];
        }
      >;
    };
    const allSteps = parsed.jobs["app-browser-webkit"]?.steps ?? [];
    expect(allSteps.find((step) => step.id === "install")?.run).toBe(
      "bun install --frozen-lockfile",
    );
    expect(allSteps.find((step) => step.id === "config")?.run).toBe(
      "bun run generate:app-config",
    );
    const steps = allSteps.filter((step) => step.run?.includes("bun test"));
    expect(steps).toHaveLength(3);
    for (const step of steps.slice(1)) {
      expect(step.if).toBe(
        expression(
          "!cancelled() && steps.install.outcome == 'success' && steps.config.outcome == 'success'",
        ),
      );
      expect(step["continue-on-error"]).toBeUndefined();
    }
  });

  test("ci.yml: the WebKit list fits the iPix standard runner", () => {
    // Apply upstream's 4-core configuration to all iPix runs, not only external PRs.
    const parsed = Bun.YAML.parse(
      readFileSync(join(ROOT, ".github/workflows/ci.yml"), "utf8"),
    ) as {
      jobs: Record<
        string,
        {
          "runs-on"?: string;
          "timeout-minutes"?: string | number;
          env?: Record<string, string>;
          steps?: { run?: string }[];
        }
      >;
    };
    const job = parsed.jobs["app-browser-webkit"];
    expect(job?.["runs-on"]).toBe("ubuntu-latest");
    expect(job?.env?.TEST_WORKERS).toBe("2");
    expect(job?.env?.TEST_TIMEOUT_MS).toBe("15000");
    expect(job?.["timeout-minutes"]).toBe(60);
    const list = (job?.steps ?? [])
      .map((step) => step.run ?? "")
      .find((run) => /\bbun test --parallel\b/.test(run));
    expect(list).toContain(
      'bun test --parallel="$TEST_WORKERS" --timeout="$TEST_TIMEOUT_MS" ',
    );
    const clipboard = (job?.steps ?? [])
      .map((step) => step.run ?? "")
      .find((run) => run.includes("copies with one press"));
    expect(clipboard).toContain(
      'bun test --timeout="$TEST_TIMEOUT_MS" app/tests/connect-your-ai.test.tsx',
    );
  });

  test("desktop.yml: core, each platform the shared build makes, and the live tests beside them", () => {
    const names = jobNames("desktop.yml");
    expect(names).toContain("core");
    const parsed = Bun.YAML.parse(
      readFileSync(join(ROOT, ".github/workflows/desktop.yml"), "utf8"),
    ) as {
      jobs: {
        app: { with: { platforms: string } };
        live: { if: string };
      };
    };
    expect(JSON.parse(parsed.jobs.app.with.platforms)).toEqual([
      "macos",
      "windows",
      "linux",
    ]);
    const live = names.filter((name) => name.startsWith("live ("));
    expect(live.length).toBeGreaterThan(0);
    expect(DESKTOP_RULES.find((rule) => rule.output === "app")?.checks).toEqual(
      live,
    );
    // The live jobs stand on the app's gate, so a commit that skips the builds skips them too.
    expect(parsed.jobs.live.if).toBe("needs.changes.outputs.app == 'true'");
  });

  // The Docker regression tests moved out of the Linux build into desktop.yml's live jobs. Every
  // suite still runs, and runs once.
  test("desktop.yml's live jobs run every Docker regression suite once", () => {
    const parsed = Bun.YAML.parse(
      readFileSync(join(ROOT, ".github/workflows/desktop.yml"), "utf8"),
    ) as {
      jobs: {
        live: {
          strategy: { matrix: { suite: string[] } };
          steps: { if?: string; run?: string }[];
        };
      };
    };
    const { suite } = parsed.jobs.live.strategy.matrix;
    const runs = parsed.jobs.live.steps.filter((step) =>
      step.run?.includes("--ignored"),
    );
    expect(
      runs.map((step) => step.run?.match(/--lib (\S+) --/)?.[1]).sort(),
    ).toEqual([
      "ai_connection::tests::real_engine",
      "host_access::live",
      "local_eval::stack_lost_live::engine",
      "local_images::live",
      "netavark_rules::live",
      "update_ready::live",
    ]);
    for (const step of runs) {
      expect(suite.map((name) => `matrix.suite == '${name}'`)).toContain(
        step.if,
      );
    }
    for (const name of suite) {
      expect(runs.some((step) => step.if === `matrix.suite == '${name}'`)).toBe(
        true,
      );
    }
  });
});
