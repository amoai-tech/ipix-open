// Real pin checks against disposable fixtures. No registry write or deployment.
import { expect, setDefaultTimeout, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

setDefaultTimeout(20_000);
const root = join(import.meta.dir, "..");
const original = await Bun.file(
  join(root, "config/ipix/mastra-release.json"),
).json();
const run = async (
  pin: unknown,
  image?: string,
  mode: "valid" | "reject" = "valid",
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
        cwd: root,
        env: {
          ...process.env,
          IPIX_MASTRA_RELEASE_PIN: join(dir, "pin.json"),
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
  const r = await run(original, original.image);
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
