# Build from the repository root with -f services/ipix-planner/Dockerfile
FROM oven/bun:1.4.5-alpine@sha256:da816670775f4c2b4e990b6b1847cf5540dcdc721a42033dd331ce7a88ba6a3b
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
