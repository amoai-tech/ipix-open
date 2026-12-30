import { expect, test } from "bun:test";
import {
  type NvidiaEvidence,
  nvidiaProvider,
  requiredScenarios,
  validNvidiaEvidence,
} from "./qa-nvidia-evidence";

const expected = {
  revision: "a".repeat(40),
  core: "1.91.0",
  lockSha256: "c".repeat(64),
};
const fixture: NvidiaEvidence = {
  provider: nvidiaProvider.id,
  model: nvidiaProvider.model,
  endpoint: nvidiaProvider.endpoint,
  ...expected,
  mode: "live",
  exitCode: 0,
  scenarios: requiredScenarios,
  requests: 8,
};

test("NVIDIA evidence is scoped to its own provider and exact revision", () => {
  expect(validNvidiaEvidence(fixture, expected)).toBe(true);
  for (const provider of ["openai", "anthropic", "google", "xai"])
    expect(validNvidiaEvidence({ ...fixture, provider }, expected)).toBe(false);
  expect(validNvidiaEvidence(fixture, { ...expected, core: "1.89.0" })).toBe(
    false,
  );
  expect(
    validNvidiaEvidence(fixture, { ...expected, revision: "b".repeat(40) }),
  ).toBe(false);
});

test("replay, failed and incomplete QA cannot certify NVIDIA", () => {
  expect(validNvidiaEvidence({ ...fixture, mode: "replay" }, expected)).toBe(
    false,
  );
  expect(validNvidiaEvidence({ ...fixture, exitCode: 1 }, expected)).toBe(
    false,
  );
  expect(validNvidiaEvidence({ ...fixture, scenarios: [] }, expected)).toBe(
    false,
  );
  expect(
    validNvidiaEvidence(
      { ...fixture, endpoint: "https://api.openai.com/v1" },
      expected,
    ),
  ).toBe(false);
});

test("lockfile identity must match and be a SHA-256 digest", () => {
  expect(
    validNvidiaEvidence(fixture, { ...expected, lockSha256: "d".repeat(64) }),
  ).toBe(false);
  expect(validNvidiaEvidence({ ...fixture, lockSha256: "" }, expected)).toBe(
    false,
  );
});

test("private runtime requires both distinct NVIDIA models for the same identity", async () => {
  const { validPrivateRuntimeEvidence } = await import("./qa-nvidia-evidence");
  const superEvidence = {
    ...fixture,
    model: "nvidia/nemotron-3.5-super-vl-120b-a12b",
  };
  expect(validPrivateRuntimeEvidence([fixture, superEvidence], expected)).toBe(
    true,
  );
  expect(
    validPrivateRuntimeEvidence(
      [
        { ...fixture, requests: 15 },
        { ...superEvidence, requests: 15 },
      ],
      expected,
    ),
  ).toBe(true);
  expect(validPrivateRuntimeEvidence([fixture], expected)).toBe(false);
  expect(validPrivateRuntimeEvidence([fixture, fixture], expected)).toBe(false);
  expect(
    validPrivateRuntimeEvidence(
      [fixture, { ...superEvidence, revision: "b".repeat(40) }],
      expected,
    ),
  ).toBe(false);
  expect(
    validPrivateRuntimeEvidence(
      [fixture, { ...superEvidence, exitCode: 1 }],
      expected,
    ),
  ).toBe(false);
  expect(
    validPrivateRuntimeEvidence(
      [fixture, { ...superEvidence, provider: "openai" }],
      expected,
    ),
  ).toBe(false);
  expect(validPrivateRuntimeEvidence([fixture, null], expected)).toBe(false);
  expect(
    validPrivateRuntimeEvidence(
      [fixture, { ...superEvidence, requests: 16 }],
      expected,
    ),
  ).toBe(false);
});
