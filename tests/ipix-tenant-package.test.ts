import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

// Each test starts processes or reads trees: room for a loaded runner.
setDefaultTimeout(15_000);

const root = join(import.meta.dir, "..");
const dir = join(root, "config/ipix");
const read = (file: string) => parse(readFileSync(join(dir, file), "utf8"));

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

  test("ships two built-in coworkers, and one remote that is off until its address is set", () => {
    const { agents } = read("agents.yaml");
    const { skills } = read("skills.yaml");
    const { channels } = read("channels.yaml");
    const slugs = new Set(skills.map((s: { slug: string }) => s.slug));
    const ids = new Set(agents.map((a: { id: string }) => a.id));
    expect(ids.size).toBe(agents.length);
    expect(slugs.size).toBe(skills.length);
    expect(
      agents
        .filter((a: { type: string }) => a.type === "built-in")
        .map((a: { name: string }) => a.name),
    ).toEqual(["Production Assistant", "Brand Knowledge"]);
    const remote = agents.filter(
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
    expect(ids.has("ipix-production-planner")).toBe(false);
    expect(
      channels.flatMap(
        (c: { permitted_agents: string[] }) => c.permitted_agents,
      ),
    ).not.toContain("ipix-production-planner");
    for (const a of agents) {
      for (const slug of a.skills ?? []) expect(slugs.has(slug)).toBe(true);
    }
    for (const c of channels) {
      for (const id of c.permitted_agents) expect(ids.has(id)).toBe(true);
    }
    expect(
      readdirSync(join(dir, "agents")).filter((f) => f.endsWith(".yaml")),
    ).toEqual([]);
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
    for (const agent of read("agents.yaml").agents) {
      expect(agent.skills ?? []).not.toContain("bot-creator");
      expect(agent.skills ?? []).not.toContain("skill-creator");
    }
    expect(
      read("knowledge.yaml").sources.map((s: { type: string }) => s.type),
    ).toEqual(["google-drive"]);
  });
});
