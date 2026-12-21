# iPix Railway deployment

Use the existing pilot service and current `config/openbot-runtime.json` release pin. The signed vendor image and native `/init` entrypoint remain authoritative. Do not restore old release pins or enable production automatic deployment.

## Security and verification

The native supervisor initializes services with elevated privileges, then launches the API as `apiuser`, engine as `engineuser`, browser as `pwuser` and embedded PostgreSQL as `postgres`. Do not override the container user without upstream compatibility proof. Tenant configuration is read-only to the API, not to root.

Run `bash scripts/check-ipix-railway-image.sh`. The existing release provenance CI job verifies the signed image, builds the derivative and checks API privilege dropping and configuration permissions. This is image-level evidence, not live process or authentication certification.

References: https://github.com/just-containers/s6-overlay#dropping-privileges and https://docs.railway.com/builds/dockerfiles.

## Deployment gate

Verify merged-commit CI, backup recovery and staging first. Require separate production deployment approval. Preserve the existing volume and runtime credentials. Verify health, release identity, actual service process users, Google sign-in, conversation persistence and tenant isolation. Never restore over production without separate approval.
