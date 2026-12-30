// Separate iPix QA evidence; never consumed by the upstream model-lock writer.
export const nvidiaProvider = {
  id: "nvidia",
  secret: "NVIDIA_API_KEY",
  model: "nvidia/nemotron-3.5-lightning-30b-a3b",
  endpoint: "https://integrate.api.nvidia.com/v1/chat/completions",
} as const;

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
};

export function validNvidiaEvidence(
  evidence: NvidiaEvidence,
  expected: { revision: string; core: string; lockSha256: string },
): boolean {
  return (
    evidence.provider === nvidiaProvider.id &&
    evidence.model === nvidiaProvider.model &&
    evidence.endpoint === nvidiaProvider.endpoint &&
    /^[a-f0-9]{40}$/.test(expected.revision) &&
    evidence.revision === expected.revision &&
    /^\d+\.\d+\.\d+$/.test(expected.core) &&
    evidence.core === expected.core &&
    /^[a-f0-9]{64}$/.test(expected.lockSha256) &&
    evidence.lockSha256 === expected.lockSha256 &&
    evidence.mode === "live" &&
    evidence.exitCode === 0 &&
    requiredScenarios.every((scenario) => evidence.scenarios.includes(scenario))
  );
}
