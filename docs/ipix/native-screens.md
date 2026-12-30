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
