# Docker/VPS support

User request 2026-12-27: build Docker and support running on a VPS. Existing Phase 1 code remains the core; original SPEC is preserved. No VPS address/access supplied, so scope is local image/Compose implementation and actual container verification, plus documented remote deployment; do not claim deployment to a real VPS.

Acceptance:
1. Build a Linux non-root runtime image with Node and verified Codex 0.180.0; keep credentials/source secrets outside build context/layers.
2. Compose runs one persistent CLI container with private D-Bus and password-protected GNOME Secret Service, read-only root, writable tmpfs and persistent data volume. No public port, privileged mode, Docker socket or provider fallback. A volume-wide flock prevents concurrent keyring daemons.
3. Keyring unlock password is a mounted Docker secret, not an environment variable/build argument. Missing/wrong password fails safely without replacing data. Application continues to require keyring; no plaintext auth.json fallback.
4. Add login --device-auth using supported account/login/start chatgptDeviceCode; display verificationUrl/userCode without opening a browser in the container. Preserve desktop browser flow and identity checks.
5. Metadata and an actual test keyring item survive container recreation at stable paths. Validate wrong password and missing secret failures; healthcheck never calls OpenAI or consumes quota.
6. Host build/lint/typecheck/unit/focused integration and real Docker build/runtime tests pass. Test real installed Codex unauthenticated in Linux container; do not represent fixture/device-code contract tests as actual ChatGPT login.
7. Document VPS setup, passphrase permissions/backup, normal commands, lifecycle/recovery and limitations. Update architecture/ADR/tasks/handoff/context.

Non-goals: web UI, HTTP service, scheduler, unattended model requests, exposing OAuth callback ports, uploading existing global auth, deploying to an unspecified VPS, changing host Docker/global agent settings.
