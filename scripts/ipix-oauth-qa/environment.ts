// QA-only deployment guard, not a database authorization boundary.
// Only the isolated local OAuth compatibility fixture is enabled. Hosted QA is
// intentionally fail-closed until an approved origin/project pair is added in a
// reviewed change; the known production projects remain disabled.
const localProject = "http://127.0.0.1:56421";
const localOrigin = "http://127.0.0.1:4175";

export type OAuthEnvironment = {
  dev: boolean;
  origin: string;
  url?: string;
  key?: string;
};

export function isOAuthEnvironmentEnabled(
  config: OAuthEnvironment,
): config is OAuthEnvironment & { url: string; key: string } {
  return (
    config.key?.startsWith("sb_publishable_") === true &&
    config.dev &&
    config.url === localProject &&
    config.origin === localOrigin
  );
}
