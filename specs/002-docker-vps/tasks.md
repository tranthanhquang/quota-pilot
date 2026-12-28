# Docker/VPS checklist — authoritative

2026-12-27: packaging/runtime implementation **DONE** on Linux ARM64; authorized native amd64 VPS deployment verified in [feature005](../005-vps-deploy/tasks.md). Live account acceptance remains **PARTIAL**; D06 is blocked. [Spec](spec.md), [plan](plan.md), [operations](../../docs/DOCKER.md), [exact handoff](../../.agent/handoff.md).

| ID | Status | Objective / acceptance | Depends on | Files / actual evidence |
|---|---|---|---|---|
| D01 | DONE | Inspect code/callers/Docker and official headless auth; spec/plan/ADR before edits | — | Docker Engine 29.10.2/Compose 5.8.1 available; official app-server/device-auth and Debian keyring manuals |
| D02 | DONE | Device-code login preserving browser flow and identity/history contracts | D01 | interface/core/provider/CLI/fixtures/tests; build/lint/typecheck pass; provider device success/untrusted URL/auth failure and service forwarding tests pass |
| D03 | DONE | Non-root Docker/Compose, persistent encrypted keyring, singleton/readiness/secret fail-closed | D01 | Dockerfile/.dockerignore/compose/docker scripts; actual startup/health/keyring/read-only/no-port assertions pass |
| D04 | DONE | Actual image/container suite, recreation, wrong/missing secret, Linux Codex preflight | D02,D03 | npm run test:docker exit 0; test-owned containers/volume/tag/secret removed, requested gpt-quota-manager:local image retained |
| D05 | DONE | Host/container gates, review, docs/context/tasks/handoff | D04 | build/lint/typecheck exit 0; unit 25/25; integration 49/49 with real local Codex smoke; audit 0; shell syntax/Compose/links pass; actual source self-review |
| D06 | BLOCKED | Real ChatGPT device login/two-account quota/model and deployment to user's VPS; amd64 runtime | D05 | VPS/amd64 deployment now verified in feature005 (healthy/auth/assets/Codex/preflight/persistence); interactive real ChatGPT device login/two-account quota/model still required. CI job itself not run remotely |

## Evidence and history

- Phase 1 historical checklist remains ../001-phase1-mvp/tasks.md. No original user documentation/source was reset; no Git repo/HEAD/commit/push/deploy exists.
- Initial Docker build downloaded Debian packages/verified Codex. Final image linux/arm64, Node 24.24.0, Codex 0.180.0, USER node; tag gpt-quota-manager:local.
- Real keyring test stored a generated synthetic value, verified it was absent as plaintext in persistent .keyring bytes, recreated container, verified exact value and SQLite metadata, refused a second daemon, rejected wrong/missing password, restored original password and verified original value/data intact. No OAuth or inference sent.
- npm run test:docker uses unique resources and cleans them. User's normal project was not started and no real secret/volume was created for it. Manual setup requires generating the private passphrase once as documented.
- Scope excludes public service, dashboard, scheduler, plaintext credentials, new provider/endpoint, copying global auth, VPS access without a target. AgentMemory retrieval empty; durable context saved in repository because session scope remains unconfirmed.

- Subsequent user-requested cleanup: gpt-quota-manager:local was removed locally (docker image rm exit0, image listing empty); no matching containers/volumes existed. Source preserved, shared build cache not pruned. See handoff removal entry; previous retained-image statement is historical.
