import { join } from "node:path";
import { BOOKING_PATH, BOOKING_REVIEW_PATH, STUDIOS_PATH } from "./booking";
import {
  BRAND_DNA_DECISION_PATH,
  BRAND_DNA_PATH,
  brandDnaHandler,
} from "./brand-dna";
import { BRAND_FORM_PATH } from "./brand-form";
import { BRAND_INTAKE_PATH, brandIntakeHandler } from "./brand-intake-handler";
import {
  brandDnaOrigins,
  brandFormOrigin,
  brandIntakeOrigins,
  consentConfig,
  shootActions,
} from "./config";
import { PLAN_PATH, REVIEW_PATH } from "./person";
import { SHOOT_PLANS_PATH, shootPlanHandler } from "./shoot-plans";

const config = consentConfig(process.env);
const dnaOrigins = brandDnaOrigins(process.env);
const intakeOrigins = brandIntakeOrigins(process.env);
const formOrigin = brandFormOrigin(process.env);
const brandDna = brandDnaHandler(config, dnaOrigins);
const intake = brandIntakeHandler(config, intakeOrigins);
const actions = shootActions(process.env);
const sendForReview = shootPlanHandler(config, actions);

// Off until the database has the booking functions these pages call.
const bookingPages =
  process.env.BOOKING_PAGES?.trim() === "true"
    ? [BOOKING_PATH, BOOKING_REVIEW_PATH, STUDIOS_PATH]
    : [];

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
    <title>iPix</title>
    <style>
      body { font: 16px/1.5 system-ui, sans-serif; max-width: 32rem; margin: 2rem auto; padding: 0 1rem; }
      pre { overflow-x: auto; }
      form input:not([type="checkbox"]), select, textarea { box-sizing: border-box; display: block; font: inherit; min-height: 2.5rem; width: 100%; }
      form > div, details > div, fieldset { margin-bottom: 1rem; }
      fieldset label { display: block; min-height: 2rem; }
      form small { display: block; }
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
    const { pathname, origin } = new URL(request.url);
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
      (intakeOrigins.includes(formOrigin ?? origin) &&
        pathname === BRAND_FORM_PATH) ||
      (actions && [PLAN_PATH, REVIEW_PATH].includes(pathname)) ||
      bookingPages.includes(pathname)
    ) {
      return new Response(page, {
        headers: { ...headers, "Content-Type": "text/html; charset=utf-8" },
      });
    }
    if (pathname === BRAND_INTAKE_PATH) return intake(request);
    if (pathname === BRAND_DNA_PATH || pathname === BRAND_DNA_DECISION_PATH) {
      return brandDna(request);
    }
    if (pathname === SHOOT_PLANS_PATH) return sendForReview(request);
    return new Response("Not found", { status: 404 });
  },
});

console.log(`iPix consent page listening on port ${server.port}`);
