import { afterAll, beforeAll, expect, test } from "bun:test";
import { join } from "node:path";

// The real service, so the headers a browser gets are the ones checked.
const port = 4400 + Math.floor(Math.random() * 500);
const at = `http://127.0.0.1:${port}`;
const company = "https://openbot.example";
let server: ReturnType<typeof Bun.spawn>;

beforeAll(async () => {
  server = Bun.spawn(
    ["bun", join(import.meta.dir, "../../services/ipix-consent/server.ts")],
    {
      env: {
        ...process.env,
        PORT: String(port),
        HOST: "127.0.0.1",
        SUPABASE_URL: "https://project.example",
        SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
        CONSENT_REDIRECT_ORIGINS: company,
        SHOOT_ACTION_ALLOWED_ORIGINS: at,
        SHOOT_PLAN_SIGNING_KEY: "a".repeat(32),
      },
      stdout: "ignore",
    },
  );
  for (let tries = 0; tries < 100; tries++) {
    if (await fetch(`${at}/oauth/login`).catch(() => null)) return;
    await Bun.sleep(100);
  }
  throw new Error("The consent service did not start");
}, 30_000);
afterAll(() => {
  server.kill();
});

const framing = async (path: string) => {
  const { headers } = await fetch(`${at}${path}`);
  return [
    headers.get("content-security-policy"),
    headers.get("x-frame-options"),
  ];
};

test("only a company's OpenBot may frame the sign-in, plan and review pages", async () => {
  for (const path of ["/oauth/login", "/oauth/plan", "/oauth/review"]) {
    expect(await framing(path)).toEqual([`frame-ancestors ${company}`, null]);
  }
});

test("nobody may frame the page that gives an app access", async () => {
  expect(await framing("/oauth/consent")).toEqual([
    "frame-ancestors 'none'",
    "DENY",
  ]);
});
