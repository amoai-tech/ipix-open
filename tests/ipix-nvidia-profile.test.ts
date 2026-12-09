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

const forbiddenGlobalOverrides = {
  OPENAI_BASE_URL: "https://integrate.api.nvidia.com/v1",
  // Railway reference syntax is literal, not a JavaScript interpolation.
  OPENAI_API_KEY: `\${{ NVIDIA_API_KEY }}`,
  COPILOTKIT_OPENAI_API: "chat",
  BOT_PROVIDER: "openai",
  BOT_MODEL: model,
  ROUTER_MODEL: model,
};

// Conservative guard for the tracked templates, not a general shell parser.
function activeRoutingDefaults(dockerfile: string, env: string): string[] {
  const found = new Set<string>();
  const declarations = dockerfile.replace(/\\\r?\n/g, " ");
  for (const [name, value] of Object.entries({
    ...forbiddenGlobalOverrides,
    ...profile,
  })) {
    for (const line of declarations.split("\n")) {
      if (
        /^\s*(ENV|ARG)\s/i.test(line) &&
        new RegExp(`(?:^|\\s)${name}(?:\\s|=|$)`).test(line)
      ) {
        found.add(name);
      }
    }
    for (const line of env.split("\n")) {
      const assignment = line.match(
        /^\s*(?:export\s+)?([A-Z_][A-Z0-9_]*)\s*=\s*(.*)$/,
      );
      if (assignment?.[1] === name && assignment[2].includes(value)) {
        found.add(name);
      }
    }
  }
  return [...found];
}

describe("opt-in iPix personal AI connection profile", () => {
  test("opts into native personal keys without replacing the shared provider", () => {
    expect(profile).toEqual({ OPENBOT_PERSONAL_AI: "keys" });
  });

  test("keeps the shared package default and credential reference unchanged", () => {
    expect(parse(read("config/ipix/model.yaml")).model).toEqual({
      provider: "openai",
      credential_secret_ref: "openai-api-key",
      default_model: "gpt-5.6-terra",
    });
  });

  test("does not activate the profile in the image or local default configuration", () => {
    expect(
      activeRoutingDefaults(read("Dockerfile.railway"), read(".env.example")),
    ).toEqual([]);
  });

  test("activation guard rejects alternate declaration syntax", () => {
    for (const dockerfile of [
      'ENV OPENAI_BASE_URL="https://integrate.api.nvidia.com/v1"',
      "ENV OPENAI_BASE_URL https://integrate.api.nvidia.com/v1",
      "ENV OTHER=1 BOT_MODEL=nvidia/nemotron-3.5-lightning-30b-a3b",
      "ARG OPENAI_BASE_URL",
    ]) {
      expect(activeRoutingDefaults(dockerfile, "")).not.toEqual([]);
    }
    for (const env of [
      "OPENAI_BASE_URL=https://integrate.api.nvidia.com/v1 # note",
      'export OPENAI_BASE_URL = "https://integrate.api.nvidia.com/v1"',
      "BOT_MODEL='nvidia/nemotron-3.5-lightning-30b-a3b'",
    ]) {
      expect(activeRoutingDefaults("", env)).not.toEqual([]);
    }
    expect(
      activeRoutingDefaults(
        "# ENV OPENAI_BASE_URL=https://integrate.api.nvidia.com/v1",
        "# OPENAI_BASE_URL=https://integrate.api.nvidia.com/v1\nOPENAI_API_KEY=",
      ),
    ).toEqual([]);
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
