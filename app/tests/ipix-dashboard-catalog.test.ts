import { expect, setDefaultTimeout, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { OPENBOT_UI } from "@/lib/copilot/a2ui";

setDefaultTimeout(15_000);

const directory = join(import.meta.dir, "../../docs/ipix/dashboards");
const pages = readdirSync(directory).filter((file) =>
  /^(?!00)\d\d-.*\.md$/.test(file),
);

test("all 14 iPix dashboard plans declare their native UI candidates", () => {
  expect(pages).toHaveLength(14);
});

for (const file of pages) {
  test(`${file} recommends registered OpenBot components`, () => {
    const plan = readFileSync(join(directory, file), "utf8");
    const candidates = plan.match(/Native GenUI candidates: ([^.\n]+)\./)?.[1];
    expect(candidates).toBeDefined();
    const names = candidates?.replace(/; MVP option: /g, ", ").split(", ");
    for (const name of names ?? []) {
      expect(OPENBOT_UI.components.has(name), name).toBe(true);
    }
  });
}
