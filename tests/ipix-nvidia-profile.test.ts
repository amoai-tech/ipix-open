import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

const root = join(import.meta.dir, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");
const profile = JSON.parse(
  read("config/ipix/deployment/nvidia-railway-variables.json"),
) as Record<string, string>;
const model = "nvidia/nemotron-3.5-lightning-30b-a3b";

describe("opt-in iPix NVIDIA deployment profile", () => {
  test("uses the documented native Chat Completions route for Bots and router", () => {
    expect(profile).toEqual({
      OPENAI_BASE_URL: "https://integrate.api.nvidia.com/v1",
      // Railway reference syntax is literal, not a JavaScript interpolation.
      OPENAI_API_KEY: `\${{ NVIDIA_API_KEY }}`,
      COPILOTKIT_OPENAI_API: "chat",
      BOT_PROVIDER: "openai",
      BOT_MODEL: model,
      ROUTER_MODEL: model,
    });
  });

  test("keeps the shared package default and credential reference unchanged", () => {
    expect(parse(read("config/ipix/model.yaml")).model).toEqual({
      provider: "openai",
      credential_secret_ref: "openai-api-key",
      default_model: "gpt-5.6-terra",
    });
  });

  test("does not activate the profile in the image or local default configuration", () => {
    const dockerfile = read("Dockerfile.railway");
    const env = read(".env.example");
    for (const [name, value] of Object.entries(profile)) {
      // The profile is an operator-reviewed fragment, not a Docker ENV or local default.
      expect(dockerfile).not.toContain(`${name}=${value}`);
      expect(env.split("\n")).not.toContain(`${name}=${value}`);
    }
  });

  test("does not register a new agent or expand existing channel access", () => {
    const { agents } = parse(read("config/ipix/agents.yaml"));
    const { channels } = parse(read("config/ipix/channels.yaml"));
    expect(
      agents.map((agent: { id: string; type: string }) => ({
        id: agent.id,
        type: agent.type,
      })),
    ).toEqual([
      { id: "general-assistant", type: "built-in" },
      { id: "knowledge", type: "built-in" },
    ]);
    for (const channel of channels) {
      expect(channel.permitted_agents).not.toContain("ipix-production-planner");
    }
  });
});
