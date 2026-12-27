import { join } from "node:path";
import { consentConfig, shootActions } from "./config";
import { REVIEW_PATH } from "./review";
import { SHOOT_PLANS_PATH, shootPlanHandler } from "./shoot-plans";

const config = consentConfig(process.env);
const actions = shootActions(process.env);
const sendForReview = shootPlanHandler(config, actions);

const build = await Bun.build({
  entrypoints: [join(import.meta.dir, "browser.ts")],
  target: "browser",
  format: "esm",
});
const script = await build.outputs[0]?.text();
if (!build.success || !script) throw new Error("Unable to build the page");

// "<" is written as an escape so no setting can close the script element.
const serialized = JSON.stringify(config).replaceAll(
  "<",
  `${String.fromCharCode(92)}x3c`,
);
const page = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>iPix sign-in</title>
    <style>
      body { font: 16px/1.5 system-ui, sans-serif; max-width: 32rem; margin: 2rem auto; padding: 0 1rem; }
      pre { overflow-x: auto; }
      button { min-height: 2.5rem; margin: 0 0.5rem 0.5rem 0; }
    </style>
  </head>
  <body>
    <main id="root"></main>
    <script>window.__IPIX_CONSENT__ = ${serialized};</script>
    <script type="module" src="/consent.js"></script>
  </body>
</html>`;

const headers = {
  "Cache-Control": "no-store",
  "Content-Security-Policy": "frame-ancestors 'none'",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
};

const server = Bun.serve({
  hostname: process.env.HOST ?? "127.0.0.1",
  port: Number(process.env.PORT ?? 4175),
  // A plan request is small; anything larger is refused before it is read.
  maxRequestBodySize: 256 * 1024,
  fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname === "/consent.js") {
      return new Response(script, {
        headers: {
          ...headers,
          "Content-Type": "text/javascript; charset=utf-8",
        },
      });
    }
    if (
      pathname === "/oauth/login" ||
      pathname === "/oauth/consent" ||
      (actions && pathname === REVIEW_PATH)
    ) {
      return new Response(page, {
        headers: { ...headers, "Content-Type": "text/html; charset=utf-8" },
      });
    }
    if (pathname === SHOOT_PLANS_PATH) return sendForReview(request);
    return new Response("Not found", { status: 404 });
  },
});

console.log(`iPix consent page listening on port ${server.port}`);
