# Mastra, as a Bot. Bun and Mastra's own server, because Mastra serves its AG-UI route itself
# rather than handing back a handler to mount.
FROM oven/bun:1.4.3-alpine@sha256:629e17411f1f129dbec3af78d5af9c9f2a937435c80349437206c6b0b7422373

WORKDIR /app
COPY agent-mastra/package.json agent-mastra/bun.lock ./
RUN bun install --frozen-lockfile

COPY shared/listen-port.ts /shared/listen-port.ts
COPY shared/model-pass.ts /shared/model-pass.ts
COPY shared/model-providers.ts /shared/model-providers.ts
COPY shared/model-providers.json /shared/model-providers.json
COPY agent-mastra/src ./src

# Built at image time, not at start: `mastra start` runs a bundle, and building on every container
# start would put a build step in front of a person waiting for a Bot.
RUN bunx mastra build --dir src/mastra

ENV PORT=4213
EXPOSE 4213
# Preload empty-provider normalization before CLI imports; use installed pinned CLI.
USER bun
CMD ["bun", "--preload", "/app/src/mastra/provider-env.ts", "/app/node_modules/mastra/dist/index.js", "start"]
