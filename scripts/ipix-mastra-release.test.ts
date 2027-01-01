// Real pin checks against disposable fixtures. No registry write or deployment.
import { afterAll, expect, setDefaultTimeout, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

setDefaultTimeout(20_000);
const root = join(import.meta.dir, "..");
const pinned = await Bun.file(
  join(root, "config/ipix/mastra-release.json"),
).json();

// A repository whose certified commit is behind main, with other versions on main since.
const fixture = mkdtempSync(join(tmpdir(), "ipix-mastra-fixture-"));
afterAll(() => {
  rmSync(fixture, { recursive: true, force: true });
});
const origin = join(fixture, "origin");
const git = (cwd: string, ...args: string[]) => {
  const r = spawnSync("git", args, { cwd, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`git ${args[0]}: ${r.stderr}`);
  return r.stdout.trim();
};
const commit = async (core: string, cli: string, bun: string) => {
  await Bun.write(
    join(origin, "ipix-mastra-runtime/package.json"),
    JSON.stringify({ dependencies: { "@mastra/core": core, mastra: cli } }),
  );
  await Bun.write(
    join(origin, "agent-mastra/Dockerfile"),
    `FROM oven/bun:${bun}-alpine@sha256:${"a".repeat(64)}\n`,
  );
  git(origin, "add", ".");
  const author = ["-c", "user.name=Test", "-c", "user.email=test@example.test"];
  git(origin, ...author, "commit", "--quiet", "--no-gpg-sign", "-m", core);
  return git(origin, "rev-parse", "HEAD");
};
git(fixture, "init", "--quiet", "--initial-branch=main", origin);
// GitHub serves any commit by its id.
git(origin, "config", "uploadpack.allowAnySHA1InWant", "true");
for (const file of ["verify-ipix-mastra-release.sh", "gh.sh", "retry.sh"])
  cpSync(join(root, "scripts", file), join(origin, "scripts", file));
const certified = await commit(pinned.core, pinned.cli, pinned.bun);
await commit("9.9.9", "9.9.9", "9.9.9");
const original = { ...pinned, sourceCommit: certified };

// As CI checks out: main's last commit alone, so not the certified one.
const checkout = () => {
  const clone = mkdtempSync(join(fixture, "clone-"));
  git(clone, "clone", "--quiet", "--depth=1", `file://${origin}`, ".");
  return clone;
};
const has = (clone: string, id: string) =>
  spawnSync("git", ["cat-file", "-e", `${id}^{commit}`], { cwd: clone })
    .status === 0;

const run = async (
  pin: unknown,
  image?: string,
  mode: "valid" | "reject" = "valid",
  cwd = checkout(),
) => {
  const dir = mkdtempSync(join(tmpdir(), "ipix-mastra-release-"));
  try {
    await Bun.write(join(dir, "pin.json"), JSON.stringify(pin));
    const gh = join(dir, "gh");
    await Bun.write(
      gh,
      `#!/bin/sh\nprintf "%s\\n" "$@" > "$GH_TEST_ARGS"\nif [ "$GH_TEST_MODE" = reject ]; then echo "untrusted provenance" >&2; exit 1; fi\ncase " $* " in *" oci://$GH_TEST_EXPECT_IMAGE "*) ;; *) echo "incorrect signed image" >&2; exit 1 ;; esac\ncase " $* " in *" --source-digest $GH_TEST_EXPECT_SOURCE "*) ;; *) echo "incorrect signed source" >&2; exit 1 ;; esac\ncase " $* " in *" --signer-workflow amoai-tech/ipix-open/.github/workflows/ipix-mastra-image.yml "*) ;; *) exit 1 ;; esac\ncase " $* " in *" --source-ref refs/heads/main "*) ;; *) exit 1 ;; esac\nexit 0\n`,
    );
    expect(spawnSync("chmod", ["700", gh]).status).toBe(0);
    const argsFile = join(dir, "args");
    const result = spawnSync(
      "bash",
      [
        "scripts/verify-ipix-mastra-release.sh",
        ...(image ? ["--deployed-image", image] : []),
      ],
      {
        cwd,
        env: {
          ...process.env,
          IPIX_MASTRA_RELEASE_PIN: join(dir, "pin.json"),
          RETRY_FIRST_DELAY: "0",
          GH_REAL_BIN: gh,
          GH_TEST_ARGS: argsFile,
          GH_TEST_MODE: mode,
          GH_TEST_EXPECT_IMAGE: original.image,
          GH_TEST_EXPECT_SOURCE: original.sourceCommit,
          GH_ATTEMPTS: "1",
        },
        encoding: "utf8",
      },
    );
    return {
      ...result,
      args: (await Bun.file(argsFile).exists())
        ? await Bun.file(argsFile).text()
        : "",
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

test("accepts the certified image only when GitHub verifies the source workflow and main ref", async () => {
  const clone = checkout();
  expect(has(clone, certified)).toBe(false);
  const r = await run(original, original.image, "valid", clone);
  expect(r.stderr).toBe("");
  expect(r.status).toBe(0);
  expect(r.args).toContain(`oci://${original.image}`);
  expect(r.args).toContain(original.sourceCommit);
  expect(r.args).toContain(
    "amoai-tech/ipix-open/.github/workflows/ipix-mastra-image.yml",
  );
  expect(r.args).toContain("refs/heads/main");
});

test("rejects a different deployed image, invalid digest, wrong source and mismatched versions", async () => {
  const cases = [
    [{ ...original, image: original.image.replace(/.$/, "X") }, undefined],
    [original, original.image.replace(/.$/, "f")],
    [{ ...original, sourceCommit: "not-a-commit" }, undefined],
    [{ ...original, sourceCommit: "0".repeat(40) }, undefined],
    [{ ...original, image: original.image.replace(/.$/, "f") }, undefined],
    [{ ...original, core: "1.82.0" }, undefined],
    [{ ...original, cli: "1.38.0" }, undefined],
    [{ ...original, bun: "1.0.0" }, undefined],
    [
      {
        ...original,
        image: original.image.replace("amoai-tech", "copilotkit"),
      },
      undefined,
    ],
  ] as const;
  for (const [pin, image] of cases)
    expect((await run(pin, image)).status).not.toBe(0);
});

test("rejects missing or incorrect Sigstore provenance, including otherwise valid image fields", async () => {
  const r = await run(original, original.image, "reject");
  expect(r.status).not.toBe(0);
  expect(r.stderr).toContain("untrusted provenance");
});

test("says the certified commit is missing when origin does not have it", async () => {
  const r = await run({ ...original, sourceCommit: "0".repeat(40) });
  expect(r.status).not.toBe(0);
  expect(r.stderr).toContain("is not available from origin");
});

test("reports a missing certified commit in a full clone without an empty-array error", async () => {
  const clone = mkdtempSync(join(fixture, "full-clone-"));
  git(clone, "clone", "--quiet", `file://${origin}`, ".");
  const r = await run(
    { ...original, sourceCommit: "0".repeat(40) },
    undefined,
    "valid",
    clone,
  );
  expect(r.status).not.toBe(0);
  expect(r.stderr).toContain("is not available from origin");
  expect(r.stderr).not.toContain("unbound variable");
});
