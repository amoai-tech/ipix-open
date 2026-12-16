# Build from the repository root with -f services/ipix-planner/Dockerfile
FROM oven/bun:1.4.3-alpine@sha256:629e17411f1f129dbec3af78d5af9c9f2a937435c80349437206c6b0b7422373
WORKDIR /app/services/ipix-planner
COPY services/ipix-planner/package.json services/ipix-planner/bun.lock ./
RUN bun install --production --frozen-lockfile
COPY shared/listen-port.ts /app/shared/listen-port.ts
COPY services/ipix-planner/src ./src
RUN bun run build
ENV PORT=4213
EXPOSE 4213
USER bun
CMD ["bun","run","start"]
