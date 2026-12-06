import { expect, test } from "bun:test";
import * as detector from "../scripts/ipix-upstream-check";

const latest = { tag_name: "v1.2.11", draft: false, prerelease: false };
test("compares numeric stable versions, not strings", () => {
  expect(detector.upgradeDecision("1.2.7", latest, [], [])).toBe("dispatch");
  expect(detector.upgradeDecision("1.2.11", latest, [], [])).toBe("current");
  expect(detector.upgradeDecision("1.3.0", latest, [], [])).toBe("current");
});
test("never selects a draft, prerelease or malformed tag", () => {
  expect(
    detector.upgradeDecision("1.2.7", { ...latest, draft: true }, [], []),
  ).toBe("unstable");
  expect(
    detector.upgradeDecision("1.2.7", { ...latest, prerelease: true }, [], []),
  ).toBe("unstable");
  expect(() =>
    detector.upgradeDecision(
      "1.2.7",
      { ...latest, tag_name: "v1.2.11;bad" },
      [],
      [],
    ),
  ).toThrow();
});
test("skips open upgrade PRs and active or already attempted release runs", () => {
  expect(
    detector.upgradeDecision(
      "1.2.7",
      latest,
      [{ headRefName: "upgrade/upstream-1", title: "anything" }],
      [],
    ),
  ).toBe("open-pr");
  expect(
    detector.upgradeDecision(
      "1.2.7",
      latest,
      [
        {
          headRefName: "chore/upgrade",
          title: "Upgrade iPix to OpenBot v1.2.10",
        },
      ],
      [],
    ),
  ).toBe("open-pr");
  expect(
    detector.upgradeDecision(
      "1.2.7",
      latest,
      [],
      [{ displayTitle: "anything", status: "in_progress" }],
    ),
  ).toBe("active-run");
  expect(
    detector.upgradeDecision(
      "1.2.7",
      latest,
      [],
      [{ displayTitle: "OpenBot upgrade v1.2.11", status: "completed" }],
    ),
  ).toBe("already-attempted");
});
