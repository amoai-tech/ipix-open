import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dir, "..");
for (const name of [
  "ipix-supabase",
  "ipix-openbot",
  "ipix-mastra",
  "ipix-nvidia",
  "ipix-langgraph",
]) {
  test(`${name} has a read-only project configuration`, () => {
    const source = readFileSync(
      resolve(root, `.claude/agents/${name}.md`),
      "utf8",
    );
    const header = source.match(/^---\n([\s\S]*?)\n---\n/);
    expect(header).not.toBeNull();
    const metadata = Bun.YAML.parse(header?.[1] ?? "") as {
      name: string;
      description: string;
      model: string;
      tools: string;
      permissionMode: string;
      skills?: string[];
      maxTurns?: number;
      disallowedTools?: string;
      memory?: unknown;
      mcpServers?: unknown;
    };
    expect(metadata.name).toBe(name);
    expect(metadata.description.length).toBeGreaterThan(50);
    expect(metadata.model).toBe("inherit");
    expect(metadata.tools).toBe("Read, Glob, Grep");
    expect(metadata.permissionMode).toBe("dontAsk");
    expect(metadata.memory).toBeUndefined();
    expect(metadata.mcpServers).toBeUndefined();
    if (typeof metadata.maxTurns !== "number") {
      throw new Error(`${name}: required maxTurns must be a number`);
    }
    if (typeof metadata.disallowedTools !== "string") {
      throw new Error(`${name}: required disallowedTools must be a string`);
    }
    expect(metadata.maxTurns).toBe(30);
    expect(metadata.disallowedTools.split(/,\s*/)).toContain("mcp__memory");
    const preloads: Record<string, string[]> = {
      "ipix-openbot": ["ponytail-openbot"],
      "ipix-mastra": ["mastra"],
      "ipix-nvidia": ["mastra"],
      "ipix-supabase": ["ipix-supabase"],
      "ipix-langgraph": [],
    };
    expect(metadata.skills ?? []).toEqual(preloads[name]);
    for (const skill of metadata.skills ?? []) {
      expect(
        existsSync(resolve(root, `.claude/skills/${skill}/SKILL.md`)),
      ).toBe(true);
    }
  });
}

test("project denies common credential paths and bypass mode", () => {
  const settings = JSON.parse(
    readFileSync(resolve(root, ".claude/settings.json"), "utf8"),
  );
  expect(settings.permissions.disableBypassPermissionsMode).toBe("disable");
  for (const rule of [
    "Read(//**/.env*)",
    "Read(//**/egress.env)",
    "Read(//**/*.pem)",
    "Read(//**/*.key)",
    "Read(//**/*.p8)",
    "Read(//**/*.p12)",
    "Read(//**/*.jks)",
    "Read(//**/*.keystore)",
    "Read(//**/credentials.json)",
    "Read(~/.ssh/**)",
    "Read(~/.aws/**)",
    "Read(~/.config/op/**)",
  ]) {
    expect(settings.permissions.deny).toContain(rule);
  }
});

test("Supabase specialist explicitly routes to all three existing skills", () => {
  const source = readFileSync(
    resolve(root, ".claude/agents/ipix-supabase.md"),
    "utf8",
  );
  for (const skill of [
    "ipix-supabase",
    "supabase",
    "supabase-postgres-best-practices",
  ]) {
    const path = `.claude/skills/${skill}/SKILL.md`;
    expect(existsSync(resolve(root, path))).toBe(true);
    expect(source).toContain(path);
  }
  expect(source).not.toContain("PR #114 is a dependency");
});

test("OpenBot specialist uses the dynamic upstream reference index", () => {
  const agent = readFileSync(
    resolve(root, ".claude/agents/ipix-openbot.md"),
    "utf8",
  );
  const skillPath = ".claude/skills/ponytail-openbot/SKILL.md";
  const skill = readFileSync(resolve(root, skillPath), "utf8");
  const pin = JSON.parse(
    readFileSync(resolve(root, ".openbot-upstream.json"), "utf8"),
  );
  expect(agent).toContain(skillPath);
  expect(skill).toContain("one private runtime per environment");
  expect(skill).toContain("`agent-mastra/`");
  expect(skill).toContain("conditional Supabase MCP");
  expect(skill).not.toContain("Prefer a narrowly isolated Planner service");
  expect(agent).toContain(".openbot-upstream.json");
  expect(pin.upstreamCommit).toMatch(/^[a-f0-9]{40}$/);
  expect(skill).toContain("blob/<upstreamCommit>/<path>");
  expect(skill).not.toContain(pin.upstreamCommit);
  for (const path of [
    "docs/coworkers.md",
    "docs/approvals.md",
    "docs/configuration.md",
    "config/ipix/model.yaml",
    "config/ipix/agents.yaml",
  ]) {
    expect(existsSync(resolve(root, path))).toBe(true);
    expect(skill).toContain(path);
  }
});

test("NVIDIA specialist references existing QA and version-aligned configuration", () => {
  const agent = readFileSync(
    resolve(root, ".claude/agents/ipix-nvidia.md"),
    "utf8",
  );
  for (const path of [
    "agent-mastra/src/mastra/index.ts",
    "agent-mastra/test/qa/qa-native-nvidia.test.ts",
    "agent-mastra/test/qa/qa-nvidia.test.ts",
    "agent-mastra/test/qa/nvidia-live.qa.ts",
    "config/ipix/model.yaml",
    "shared/model-providers.ts",
    "docs/configuration.md",
    "docs/ipix/20-mastra-completion-plan.md",
    "Dockerfile.railway",
    "scripts/model-compat.ts",
    "scripts/model-replay.ts",
    ".openbot-upstream.json",
  ]) {
    expect(existsSync(resolve(root, path))).toBe(true);
    expect(agent).toContain(path);
  }
  expect(agent).not.toContain("OpenBot/blob/main/");
  expect(agent).toContain("blob/<upstreamCommit>/<path>");
  expect(agent).toContain(
    "NVIDIA wire ID (Lightning, text): nvidia/nemotron-3.5-lightning-30b-a3b",
  );
  expect(agent).toContain(
    "Mastra native router ID (Lightning): nvidia/nvidia/nemotron-3.5-lightning-30b-a3b",
  );
  expect(agent).toContain(
    "alias equivalence and native router ID remain NOT VERIFIED",
  );
});

test("LangGraph specialist references both native engines and shared routing", () => {
  const agent = readFileSync(
    resolve(root, ".claude/agents/ipix-langgraph.md"),
    "utf8",
  );
  const routing = readFileSync(resolve(root, "CLAUDE.md"), "utf8");
  for (const path of [
    "agent-langgraph-ts/package.json",
    "agent-langgraph-ts/package-lock.json",
    "agent-langgraph-ts/src/run.ts",
    "agent-langgraph-agui/requirements.txt",
    "agent-langgraph-agui/src/main.py",
    ".openbot-upstream.json",
    ".claude/skills/ponytail-openbot/SKILL.md",
  ]) {
    expect(existsSync(resolve(root, path))).toBe(true);
    expect(agent).toContain(path);
  }
  for (const name of [
    "ipix-openbot",
    "ipix-mastra",
    "ipix-nvidia",
    "ipix-supabase",
    "ipix-langgraph",
  ]) {
    expect(
      routing.split("\n").some((line) => line.startsWith(`- ${name}:`)),
    ).toBe(true);
  }
  expect(agent).toContain("<upstreamCommit>");
});

test("LangGraph specialist routes to official skills without expanding permissions", () => {
  const agent = readFileSync(
    resolve(root, ".claude/agents/ipix-langgraph.md"),
    "utf8",
  );
  const header = agent.match(/^---\n([\s\S]*?)\n---\n/);
  const metadata = Bun.YAML.parse(header?.[1] ?? "") as { skills?: string[] };
  expect(metadata.skills).toBeUndefined();
  const boundary = ".claude/skills/README-ipix-langchain.md";
  expect(existsSync(resolve(root, boundary))).toBe(true);
  expect(agent).toContain(boundary);
  expect(agent.indexOf(boundary)).toBeLessThan(
    agent.indexOf(".claude/skills/langchain-build-agent/SKILL.md"),
  );
  for (const skill of [
    "langchain-build-agent",
    "langchain-agent-tracing",
    "langchain-agent-experiments",
    "langchain-agent-monitoring",
  ]) {
    const path = `.claude/skills/${skill}/SKILL.md`;
    expect(existsSync(resolve(root, path))).toBe(true);
    expect(agent).toContain(path);
  }
});

test("credential policy documents team scope and safe committed template access", () => {
  const guide = readFileSync(resolve(root, "AGENTS.md"), "utf8");
  expect(guide).toContain(
    "entire repository, not just the engineering specialists",
  );
  for (const path of [
    ".env.example",
    ".env.personal.example",
    "mobile/.env.example",
  ]) {
    expect(existsSync(resolve(root, path))).toBe(true);
    expect(guide).toContain(`git show HEAD:${path}`);
  }
  expect(guide).toContain("they do not run shell commands");
});

test("safe environment reference contains exactly the template variable names", () => {
  const reference = readFileSync(
    resolve(root, "docs/ipix/environment-variable-reference.md"),
    "utf8",
  );
  const paths = [
    ".env.example",
    ".env.personal.example",
    "mobile/.env.example",
  ];
  const sections = reference.split(/^## /m).slice(1);
  expect(sections.length).toBe(paths.length);
  for (const [index, path] of paths.entries()) {
    const [heading, ...lines] = sections[index].split("\n");
    expect(heading.trim()).toBe(path);
    const names = lines
      .filter((line) => line.trim())
      .map((line) => {
        const match = line.match(/^- `([A-Za-z_][A-Za-z0-9_]*)`$/);
        expect(match).not.toBeNull();
        return match?.[1];
      });
    const template = readFileSync(resolve(root, path), "utf8");
    expect(names.sort()).toEqual(
      Array.from(
        template.matchAll(/^([A-Za-z_][A-Za-z0-9_]*)=/gm),
        (match) => match[1],
      ).sort(),
    );
  }
  expect(reference).not.toMatch(/\b[A-Z_][A-Z0-9_]*\s*=/);
  expect(readFileSync(resolve(root, "AGENTS.md"), "utf8")).toContain(
    "docs/ipix/environment-variable-reference.md",
  );
});
