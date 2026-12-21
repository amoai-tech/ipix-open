import { expect, setDefaultTimeout, test } from "bun:test";
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

// Each test starts processes or reads trees: room for a loaded runner.
setDefaultTimeout(15_000);

const root = resolve(import.meta.dir, "..");

function withFixture(
  check: (fixture: ReturnType<typeof createFixture>) => void,
) {
  const cwd = mkdtempSync(join(tmpdir(), "ipix-live-verifier-"));
  try {
    check(createFixture(cwd));
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

function installCurlFixture(cwd: string) {
  const marker = join(cwd, "requests");
  const curl = join(cwd, "bin/curl");
  writeFileSync(
    curl,
    '#!/bin/sh\nfor arg do url="$arg"; done\nprintf "%s\\n" "$url" >> "$FIXTURE_REQUESTS"\n' +
      'case "$url" in\n' +
      'https://ipix-open-pilot-production.up.railway.app/health|https://ipix-open-staging-staging.up.railway.app/health) printf "%s" "$FIXTURE_HEALTH" ;;\n' +
      'https://ipix-open-pilot-production.up.railway.app/api/auth/get-session|https://ipix-open-staging-staging.up.railway.app/api/auth/get-session) printf "%s" "$FIXTURE_SESSION" ;;\n' +
      "https://ipix-open-pilot-production.up.railway.app/api/v2/organizations/00000000-0000-0000-0000-000000000000/bots|https://ipix-open-staging-staging.up.railway.app/api/v2/organizations/00000000-0000-0000-0000-000000000000/bots)\n" +
      "  output_ok=false; status_ok=false\n" +
      '  while [ "$#" -gt 0 ]; do\n' +
      '    case "$1" in\n' +
      '      --output) [ "$2" = /dev/null ] && output_ok=true; shift ;;\n' +
      '      --write-out) [ "$2" = "%{http_code}" ] && status_ok=true; shift ;;\n' +
      "    esac\n" +
      "    shift\n" +
      "  done\n" +
      '  [ "$output_ok" = true ] && [ "$status_ok" = true ] && printf "%s" "$FIXTURE_DENIAL" ;;\n' +
      "*) exit 99 ;;\nesac\n",
  );
  chmodSync(curl, 0o755);
  return marker;
}

function createFixture(cwd: string) {
  for (const dir of ["scripts", "config", "bin"]) {
    mkdirSync(join(cwd, dir));
  }
  copyFileSync(
    join(root, "scripts/verify-ipix-live.sh"),
    join(cwd, "scripts/verify-ipix-live.sh"),
  );
  // Local fixture only. Real signatures and live deployment checks are separate.
  const commit = "a".repeat(40);
  writeFileSync(
    join(cwd, "config/openbot-runtime.json"),
    JSON.stringify({ version: "v1.2.12" }),
  );
  writeFileSync(
    join(cwd, "scripts/verify-ipix-release-pin.sh"),
    '#!/bin/sh\n[ "$#" = 1 ] && [ "$1" = --print-build-commit ] || exit 1\necho ' +
      commit +
      "\n",
  );
  const marker = installCurlFixture(cwd);
  const evidence = join(cwd, "evidence.json");
  const valid = {
    version: "v1.2.12",
    commit,
    channel: "stable",
    distributionId: "CopilotKit/OpenBot",
    repository: "CopilotKit/OpenBot",
  };
  writeFileSync(evidence, JSON.stringify(valid));
  const run = (args: string[], overrides: Record<string, string> = {}) => {
    writeFileSync(marker, "");
    const result = Bun.spawnSync(
      ["bash", "scripts/verify-ipix-live.sh", ...args],
      {
        cwd,
        env: {
          ...process.env,
          PATH: `${join(cwd, "bin")}:${process.env.PATH}`,
          FIXTURE_REQUESTS: marker,
          FIXTURE_HEALTH: '{"status":"ok"}',
          FIXTURE_SESSION: "null",
          FIXTURE_DENIAL: "401",
          ...overrides,
        },
        stdout: "pipe",
        stderr: "pipe",
      },
    );
    return {
      code: result.exitCode,
      output: result.stdout.toString(),
      error: result.stderr.toString(),
      requests: readFileSync(marker, "utf8").split("\n").filter(Boolean),
    };
  };
  return { evidence, valid, run };
}

test("public-only smoke never claims verified release identity", () => {
  withFixture(({ run }) => {
    const result = run(["--public-only"]);
    expect(result.code).toBe(0);
    expect(result.output).toContain("Runtime release identity NOT VERIFIED");
    expect(result.requests).toHaveLength(3);
  });
});

test("internal evidence mode accepts all matching identity fields", () => {
  withFixture(({ run, evidence }) => {
    const result = run(["--internal-release-file", evidence]);
    expect(result.code).toBe(0);
    expect(result.output).toContain("supplied internal release identity");
    expect(result.output).toContain("authenticated journeys remain separate");
    expect(result.requests).toHaveLength(3);
  });
});

test("internal evidence rejects mismatches in every release identity field", () => {
  withFixture(({ run, evidence, valid }) => {
    for (const [field, value] of Object.entries({
      version: "v1.2.13",
      commit: "b".repeat(40),
      channel: "preview",
      distributionId: "Other/Project",
      repository: "Other/Project",
    })) {
      writeFileSync(evidence, JSON.stringify({ ...valid, [field]: value }));
      const result = run(["--internal-release-file", evidence]);
      expect(result.code).not.toBe(0);
      expect(result.output).not.toContain("PASS:");
      expect(result.requests).toHaveLength(3);
    }
  });
});

test("invalid usage and missing or empty evidence fail before HTTP requests", () => {
  withFixture(({ run, evidence }) => {
    writeFileSync(evidence, "");
    for (const args of [
      [],
      ["--unknown"],
      ["--public-only", "extra"],
      ["--internal-release-file"],
      ["--internal-release-file", evidence],
      ["--internal-release-file", `${evidence}.missing`],
      ["--internal-release-file", evidence, "extra"],
    ]) {
      const result = run(args);
      expect(result.code).toBe(2);
      expect(result.error).toContain("Usage:");
      expect(result.output).not.toContain("PASS:");
      expect(result.requests).toHaveLength(0);
    }
  });
});

test("public smoke fails closed on unhealthy, authenticated or unprotected responses", () => {
  withFixture(({ run }) => {
    for (const overrides of [
      { FIXTURE_HEALTH: '{"status":"error"}' },
      { FIXTURE_SESSION: '{"user":"fixture"}' },
      { FIXTURE_DENIAL: "200" },
    ]) {
      const result = run(["--public-only"], overrides);
      expect(result.code).not.toBe(0);
      expect(result.output).not.toContain("PASS:");
    }
  });
});

test("explicit staging smoke never touches production", () => {
  withFixture(({ run, evidence }) => {
    for (const mode of [
      ["--public-only"],
      ["--internal-release-file", evidence],
    ]) {
      const result = run(["--environment", "staging", ...mode]);
      expect(result.code).toBe(0);
      expect(result.output).toContain("staging");
      expect(result.requests).toHaveLength(3);
      expect(
        result.requests.every((url) =>
          url.startsWith("https://ipix-open-staging-staging.up.railway.app/"),
        ),
      ).toBe(true);
    }
  });
});

test("default and explicit production smoke target only production", () => {
  withFixture(({ run }) => {
    for (const prefix of [[], ["--environment", "production"]]) {
      const result = run([...prefix, "--public-only"]);
      expect(result.code).toBe(0);
      expect(result.requests).toHaveLength(3);
      expect(
        result.requests.every((url) =>
          url.startsWith("https://ipix-open-pilot-production.up.railway.app/"),
        ),
      ).toBe(true);
    }
  });
});

test("unknown or missing environment fails before HTTP requests", () => {
  withFixture(({ run }) => {
    for (const args of [
      ["--environment"],
      ["--environment", "staging"],
      ["--environment", "preview", "--public-only"],
      ["--environment", "https://example.invalid", "--public-only"],
      [
        "--environment",
        "staging",
        "--environment",
        "production",
        "--public-only",
      ],
    ]) {
      const result = run(args);
      expect(result.code).toBe(2);
      expect(result.error).toContain("Usage:");
      expect(result.output).not.toContain("PASS:");
      expect(result.requests).toHaveLength(0);
    }
  });
});

test("missing environment mode explains the required arguments", () => {
  withFixture(({ run }) => {
    const result = run(["--environment", "staging"]);
    expect(result.code).toBe(2);
    expect(result.error).toContain("--environment requires a value and a mode");
    expect(result.requests).toHaveLength(0);
  });
});
