import { expect, test } from "bun:test";
import { frameOrigins } from "../../services/ipix-consent/config";
import { framingHeaders } from "../../services/ipix-consent/framing";

const company = "https://openbot.example";
const framers = frameOrigins({ CONSENT_FRAME_ORIGINS: company });
const denied = {
  "Content-Security-Policy": "frame-ancestors 'none'",
  "X-Frame-Options": "DENY",
};

test("only a company's OpenBot may frame the sign-in, plan and review pages", () => {
  for (const path of ["/oauth/login", "/oauth/plan", "/oauth/review"]) {
    expect(framingHeaders(path, framers)).toEqual({
      "Content-Security-Policy": `frame-ancestors ${company}`,
    });
  }
});

test("no other page is framed, and none while no address is set", () => {
  for (const path of [
    "/oauth/consent",
    "/oauth/booking",
    "/oauth/booking/review",
    "/consent.js",
  ]) {
    expect(framingHeaders(path, framers)).toEqual(denied);
  }
  expect(framingHeaders("/oauth/review", frameOrigins({}))).toEqual(denied);
});
