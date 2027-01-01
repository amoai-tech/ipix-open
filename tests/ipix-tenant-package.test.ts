import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

// Each test starts processes or reads trees: room for a loaded runner.
setDefaultTimeout(15_000);

const root = join(import.meta.dir, "..");
const dir = join(root, "config/ipix");
const read = (file: string) => parse(readFileSync(join(dir, file), "utf8"));
// The package's full roster: agents.yaml and the one-coworker files in agents/.
function readAgents() {
  const fromDir = readdirSync(join(dir, "agents"))
    .filter((file) => file.endsWith(".yaml") || file.endsWith(".yml"))
    .flatMap((file) => {
      const parsed = parse(readFileSync(join(dir, "agents", file), "utf8"));
      return Array.isArray(parsed.agents) ? parsed.agents : [parsed];
    });
  return [...read("agents.yaml").agents, ...fromDir];
}

describe("explicit iPix tenant package", () => {
  test("ships required tenant files and preserves the existing seed identity", () => {
    for (const file of [
      "brand.yaml",
      "agents.yaml",
      "channels.yaml",
      "model.yaml",
      "knowledge.yaml",
      "skills.yaml",
    ]) {
      expect(read(file)).toBeTruthy();
    }
    expect(read("brand.yaml").tenant).toEqual({
      id: "openbot",
      product_name: "iPix",
    });
    expect(readFileSync(join(root, ".env.example"), "utf8")).toContain(
      "TENANT_PACKAGE_DIR=../config/ipix\n",
    );
  });

  test("ships the built-in coworkers including the Campaign Research Desk, and one remote that is off until its address is set", () => {
    const { agents } = read("agents.yaml");
    const roster = readAgents();
    const { channels } = read("channels.yaml");
    expect(
      roster
        .filter((a: { type: string }) => a.type === "built-in")
        .map((a: { name: string }) => a.name),
    ).toEqual([
      "Production Assistant",
      "Brand Knowledge",
      "Campaign Research Desk",
    ]);
    const remote = roster.filter(
      (a: { type: string }) => a.type !== "built-in",
    );
    // The Production Assistant on the iPix Mastra service. OpenBot leaves out a remote whose
    // endpoint is blank, so a deployment that sets nothing keeps the two above.
    expect(
      remote.map(({ id, endpoint }: { id: string; endpoint: string }) => [
        id,
        endpoint,
      ]),
    ).toEqual([["production-assistant", `\${MANAGED_AGENT_AG_UI_URL:-}`]]);
    expect(agents).toHaveLength(3);
    expect(roster).toHaveLength(4);
    expect(
      channels.flatMap(
        (c: { permitted_agents: string[] }) => c.permitted_agents,
      ),
    ).not.toContain("ipix-production-planner");
  });

  test("every coworker's skills, channel grants and the Research Desk directory agree", () => {
    const roster = readAgents();
    const { skills } = read("skills.yaml");
    const { channels } = read("channels.yaml");
    const slugs = new Set(skills.map((s: { slug: string }) => s.slug));
    const ids = new Set(roster.map((a: { id: string }) => a.id));
    expect(ids.size).toBe(roster.length);
    expect(slugs.size).toBe(skills.length);
    expect(ids.has("ipix-production-planner")).toBe(false);
    for (const a of roster) {
      for (const slug of a.skills ?? []) expect(slugs.has(slug)).toBe(true);
    }
    for (const c of channels) {
      for (const id of c.permitted_agents) expect(ids.has(id)).toBe(true);
    }
    // The Research Desk is loaded from agents/, not left in the optional catalog.
    expect(
      channels.find((c: { id: string }) => c.id === "campaign-research")
        ?.permitted_agents,
    ).toEqual(["research-desk"]);
    expect(
      readdirSync(join(dir, "agents")).filter((f) => f.endsWith(".yaml")),
    ).toEqual(["research-desk.yaml"]);
  });

  test("the assistant's skills name the planner and keep the made-up-plan rule", () => {
    const { agents } = read("agents.yaml");
    const { skills } = read("skills.yaml");
    const skill = (slug: string) =>
      skills.find((s: { slug: string }) => s.slug === slug);
    // Without these the assistant writes its own budget and form link instead of drafting.
    expect(skill("shoot-plan").tools).toEqual(["ipix-brands/draft_shoot_plan"]);
    expect(skill("shoot-plan").instructions).toContain("draft_shoot_plan");
    expect(skill("shoot-plan").instructions).toContain("Without a sendLink");
    // The assistant may never open the skill, so the rule against made-up plans is always on.
    const { system_prompt, skills: held } = agents.find(
      (a: { id: string }) => a.id === "general-assistant",
    );
    // A tool a skill names is offered only when such a skill is chosen, so all of them name the planner.
    for (const slug of held) {
      expect(skill(slug).tools, slug).toContain("ipix-brands/draft_shoot_plan");
    }
    expect(system_prompt).toContain("draft_shoot_plan");
    expect(system_prompt).toContain("give no plan");
  });

  test("default assistants have no authoring grants and knowledge metadata is not OneDrive", () => {
    for (const slug of ["bot-creator", "skill-creator"]) {
      const skill = read("skills.yaml").skills.find(
        (s: { slug: string }) => s.slug === slug,
      );
      expect(skill.summary).toContain("Requires an explicit operator grant");
    }
    for (const agent of readAgents()) {
      expect(agent.skills ?? []).not.toContain("bot-creator");
      expect(agent.skills ?? []).not.toContain("skill-creator");
    }
    expect(
      read("knowledge.yaml").sources.map((s: { type: string }) => s.type),
    ).toEqual(["google-drive"]);
  });
});
