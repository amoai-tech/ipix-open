// Separate iPix QA evidence; never consumed by the upstream model-lock writer.
export const nvidiaProvider = {
  id: "nvidia",
  secret: "NVIDIA_API_KEY",
  model: "nvidia/nemotron-3.5-lightning-30b-a3b",
  endpoint: "https://integrate.api.nvidia.com/v1/chat/completions",
} as const;

export const requiredNvidiaModels = [
  nvidiaProvider.model,
  "nvidia/nemotron-3.5-super-vl-120b-a12b",
] as const;

export const requiredScenarios = [
  "tool-execution",
  "continuation",
  "tool-cancellation",
  "stream-cancellation",
  "recovery",
  "guidance",
] as const;

export type NvidiaEvidence = {
  provider: string;
  model: string;
  endpoint: string;
  revision: string;
  core: string;
  lockSha256: string;
  mode: "live" | "replay";
  exitCode: number;
  scenarios: readonly string[];
  requests: number;
};

export function validNvidiaEvidence(
  evidence: NvidiaEvidence,
  expected: {
    revision: string;
    core: string;
    lockSha256: string;
    model?: string;
  },
): boolean {
  return (
    evidence.provider === nvidiaProvider.id &&
    evidence.model === (expected.model ?? nvidiaProvider.model) &&
    evidence.endpoint === nvidiaProvider.endpoint &&
    /^[a-f0-9]{40}$/.test(expected.revision) &&
    evidence.revision === expected.revision &&
    /^\d+\.\d+\.\d+$/.test(expected.core) &&
    evidence.core === expected.core &&
    /^[a-f0-9]{64}$/.test(expected.lockSha256) &&
    evidence.lockSha256 === expected.lockSha256 &&
    evidence.mode === "live" &&
    evidence.exitCode === 0 &&
    Number.isInteger(evidence.requests) &&
    evidence.requests > 0 &&
    evidence.requests <= 15 &&
    Array.isArray(evidence.scenarios) &&
    requiredScenarios.every((scenario) => evidence.scenarios.includes(scenario))
  );
}

// This gate certifies only the private NVIDIA runtime, never upstream providers.
export function validPrivateRuntimeEvidence(
  records: readonly unknown[],
  expected: { revision: string; core: string; lockSha256: string },
): boolean {
  return (
    records.length === requiredNvidiaModels.length &&
    requiredNvidiaModels.every(
      (model) =>
        records.filter(
          (record) =>
            record !== null &&
            typeof record === "object" &&
            validNvidiaEvidence(record as NvidiaEvidence, {
              ...expected,
              model,
            }),
        ).length === 1,
    ) &&
    records.reduce<number>(
      (sum, record) => sum + (record as NvidiaEvidence).requests,
      0,
    ) <= 15
  );
}
