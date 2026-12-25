# The consent page as its own service (IPI-1504). Build from the repository root.
FROM oven/bun:1.4.5@sha256:3aa040e5445efa09d75bb428a64ba50db13e2b3ac9b6b0c7f145615f62b2ee18
WORKDIR /app
COPY services/ipix-consent/ ./
ENV HOST=0.0.0.0
USER bun
CMD ["bun", "server.ts"]
