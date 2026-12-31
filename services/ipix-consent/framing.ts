import { PLAN_PATH, REVIEW_PATH } from "./person";

// iPix's screens in OpenBot show these three pages in a frame. Nothing else may be framed: not the
// page that gives an app access, and not the booking pages.
const FRAMED = ["/oauth/login", PLAN_PATH, REVIEW_PATH];

/** Who may frame a page. The addresses are their own list: a redirect target is not thereby one. */
export function framingHeaders(
  pathname: string,
  frameOrigins: string[],
): Record<string, string> {
  return FRAMED.includes(pathname) && frameOrigins.length > 0
    ? {
        "Content-Security-Policy": `frame-ancestors ${frameOrigins.join(" ")}`,
      }
    : {
        "Content-Security-Policy": "frame-ancestors 'none'",
        "X-Frame-Options": "DENY",
      };
}
