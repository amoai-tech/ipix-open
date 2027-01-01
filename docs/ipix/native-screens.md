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

Seven listed files also exist upstream: `lib/navigation.ts`, `routeTree.gen.ts`,
`routes/-screen-guide.json`, `components/approvals/action-details.tsx`, `inline-approval.tsx`,
`waiting.tsx`, and `shared/tool-name.ts` (repository root), which
carry [the approval fix](#approvals-show-the-old-and-the-new-value). On each upgrade:

1. Start with the seven files from the new release. Restore the Brands sidebar and screen guide entries.
   Reapply only the approval changes still needed in `action-details.tsx`, `inline-approval.tsx`,
   `waiting.tsx` and `shared/tool-name.ts`. Build the app to regenerate `routeTree.gen.ts`.
2. Run `bun test --isolate app/tests/app-navigation app/tests/command-menu app/tests/screen-guide-routes app/tests/ipix-brands-screen app/tests/approval-card-changed-value`
   and `bun run --cwd app typecheck`.
3. Check `/api/plugins/call` still answers as before: it is what the Brands screen reads through.
4. Run `scripts/check-ipix-railway-image.sh`, which fails if the built app lacks the Brands screen.

## Approvals show the old and the new value

The approval distinguishes the described item from the requested arguments, without assuming every action edits the item:
**Budget (current)** $2,000 and **Budget (requested)** $5,000. A value that stays the same is listed once. The
card in the conversation and the list on the Bot's page both do this.

OpenBot v1.4.5 shows only the old value ([upstream issue 4410](https://github.com/CopilotKit/OpenBot/issues/4410),
IPI-1556). On an upgrade, if `app/tests/approval-card-changed-value.test.tsx` passes with the
release's own approval components and shared formatter, remove their overlay entries and the matching shared formatter COPY and verification exception together. Otherwise apply the fix to the new release's copies.

A request that empties a field shows (none) when the matching current field has a visible value; one whose new value is too deep for a card shows "…". A change to the person's own default ("primary" calendar, "me") is listed too. Replaced message text is shown twice, as Body (current) and Body (requested), exactly as written, markup and link addresses included. Where the app names the two differently, each keeps its own name: Text (current) and Body (requested). A reply's original message is not a replaced value, even when both messages are called `text`; its new text remains the card's plain-words preview. Empty or whitespace-only optional arguments without a visible current value are omitted. Omitted fields are not treated as deletions. Repeated labels with differing value sets distinguish current and requested values, including overlaps. These labels describe the request, not its execution semantics.

## Brands

**Brands** in the sidebar shows your company's brands. Open one to see its website, Instagram and
approved profile. **Ask iPix** opens a chat that knows which brand is open.

It reads through your own **iPix brands** connection, with the Bot that has that app. If no Bot of
yours has it, the screen says so.

The Bots' built-in screen guide comes from the upstream server, so a Bot cannot yet explain this
screen.
