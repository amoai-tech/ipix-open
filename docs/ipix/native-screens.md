# iPix screens in the OpenBot web app

The Railway image takes the web app from the official OpenBot release, then copies iPix's own files
over it. `Dockerfile.railway.dockerignore` names those files. It is the only list: the build sees
nothing else under `app/src`, and `scripts/verify-ipix-release-pin.sh` refuses any other
difference from the release.

## Add or change a screen

1. Add each file under `app/src` as one `!app/src/...` line. A directory, a pattern, a file Git does
   not track or a path outside `app/src` is refused.
2. A line for a file upstream also has (such as `lib/navigation.ts`) replaces the release's copy.
   An upgrade must merge upstream's changes into it first: the check refuses these files while the
   pinned release is newer than the integrated source.
3. A new dependency does not work: the build installs from the release's lockfile.

## Preview a screen locally

The server comes from Docker Compose and the screen from Vite. The server reads `.env` beside the
compose file it is started from, so a new worktree has none and the server stops with exit code 78,
naming the first setting it lacks. It needs, in
[configuration](../configuration.md):

- `KEY_ENCRYPTION_KEY`, its own value. Credentials saved under another key cannot be read and must
  be entered again.
- `INTELLIGENCE_API_URL`, `INTELLIGENCE_GATEWAY_WS_URL` and `CPK_INTELLIGENCE_API_KEY`.
- `DATABASE_URL`, which Compose sets itself.
- A sign-in choice: a provider, or `OPENBOT_SINGLE_USER=true` on a preview bound to this machine only.
  Single user cannot show that two companies are kept apart; test that with real sign-ins.
- `OPENBOT_INSTALL_TOKEN`, for a single-user server in a container. The browser enters once through
  `/api/install/enter?token=<token>&to=/brands`, on the address Vite serves.

The server's health check is `/health`, not `/api/health`.

Start Vite with `SERVER_PORT` set to the port the server publishes, or every `/api` request answers
502:

```sh
cd app && APP_PORT=3205 SERVER_PORT=3121 bun run dev --host 127.0.0.1 --port 3205 --strictPort
```

## Upgrade OpenBot

Three listed files also exist upstream: `lib/navigation.ts`, `routeTree.gen.ts` and
`routes/-screen-guide.json`. On each upgrade:

1. Take the new release's copy of each and add the iPix lines back: the Brands entry in the sidebar
   and in the screen guide. Regenerate `routeTree.gen.ts` by building the app; never edit it by hand.
2. Run `bun test --isolate app/tests/app-navigation app/tests/command-menu app/tests/screen-guide-routes app/tests/ipix-brands-screen`
   and `bun run --cwd app typecheck`.
3. Check `/api/plugins/call` still answers as before: it is what the Brands screen reads through.
4. Run `scripts/check-ipix-railway-image.sh`, which fails if the built app lacks the Brands screen.

## Brands

**Brands** in the sidebar shows your company's brands. Open one to see its website, Instagram and
approved profile. **Ask iPix** opens a chat that knows which brand is open.

It reads through your own **iPix brands** connection, with the Bot that has that app. If no Bot of
yours has it, the screen says so.

The Bots' built-in screen guide comes from the upstream server, so a Bot cannot yet explain this
screen.

## Shoot plan and review

A Bot's plan link and a review link can open inside OpenBot, at `/shoots/plan` and
`/shoots/review`. Each screen shows the consent service's own page in a frame, with the query and
fragment of the link. The form, the checks and the approval are the ones the page already has.

- **Sign-in.** You sign in once inside the frame, with email and password. It is your own Supabase
  sign-in: the connection OpenBot holds can read and draft, and the database refuses it approval.
- **Google.** Google does not allow its sign-in inside a frame, so the button opens a new tab. That
  sign-in does not carry into the frame when the two addresses are different sites, as two
  `up.railway.app` addresses are.
- **Who may frame it.** Only the addresses in the consent service's `CONSENT_FRAME_ORIGINS`, and only
  the sign-in, plan and review pages. With it unset, nothing may be framed.

To switch it on, set `VITE_IPIX_REVIEW_URL` on the OpenBot service to the consent service's address
and rebuild it; on the consent service set `CONSENT_FRAME_ORIGINS` to OpenBot's address. Without the variable
the screens say review is not set up. For a Bot's plan link to open here, set the `mcp` function's
`MCP_SHOOT_FORM_URL` to `https://<openbot>/shoots/plan`.
