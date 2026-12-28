# Architecture — Phase 1

## Scope and baseline

[Business requirements](SPEC.md): FR-01–FR-07 and Phase 1. FR-08 scheduler/daemon and Phase 2 are outside MVP. Discovery 2026-12-27 found documentation/Spec Kit only: no source, dependencies, database, tests, infrastructure or Git repository/revision. Constitution is an unfilled template; AGENTS.md governs. [Research](../specs/001-phase1-mvp/research.md), [ADRs](../.agent/decisions/).

## Components

```mermaid
flowchart LR
 CLI[Commander CLI] --> Service[Account and quota service]
 Service --> DB[(SQLite metadata and history)]
 Service --> Provider[Codex provider]
 Provider --> RPC[Codex app-server stdio]
 RPC --> Keyring[OS credential store]
 RPC --> OpenAI[Official Codex services]
```

CLI validates explicit account selection and confirmation. Core orchestrates lifecycle, snapshots, comparisons and history. Provider implements bounded JSONL RPC with Zod boundary validation. Storage uses Node node:sqlite, parameters, foreign keys, transactions, WAL and busy timeout. Config/security provide private OS data paths and cross-process per-account locks. Tests inject providers; production CLI always uses Codex.

Each UUID owns a permanent profiles/<uuid> CODEX_HOME. Codex keyring namespace depends on canonical home: never move/rename a profile. Force ChatGPT managed OAuth, keyring-only storage and OpenAI provider. Child environment excludes inherited auth/provider overrides and cwd is an empty application-owned workspace. Never inspect/copy global ~/.codex or user project. Raw protocol, child stderr and upstream error text are never logged/persisted. Windows relies on profile ACL/native keyring; Unix permissions are restrictive.

Account lifecycle: pending → authenticated → expired/logged_out. Metadata includes local UUID, nullable providerUserId/email/plan and login/check/success timestamps. Local ID is not an upstream workspace ID. Known identity must not change during relogin; verify userId when available, email otherwise. Relogin clears selected profile credentials first to avoid accumulated identities. Logout preserves history; confirmed remove cascades metadata/history only after Codex logout succeeds. Locks reject concurrent operations; stale locks are never automatically stolen.

Quota uses account/rateLimits/read. Select explicit codex bucket, match 300/10080-minute windows by duration, never position. Missing fields stay N/A; remaining percentage is arithmetic only on supplied valid usedPercent. resetsAt is upstream Unix seconds; countdown expiry does not establish recovery.

Manual test: lock → verify identity → before snapshot → fresh isolated ephemeral thread with empty dynamic tools/environments and explicit instructions → require server isolation acknowledgement → one fixed harmless user turn → await matching completion → after snapshot even on model failure → persist outcome/comparison. Before-read failure prevents inference; after-read failure is partial. No retries/fallback. Reject unsolicited server requests. Codex built-in transport does not retry HTTP 429; application never retries. Built-in transient network retry policy remains Codex-owned.

## Limits

Target verified Codex 0.180.0; isolatedDynamicTools is experimental, fail closed on missing acknowledgement. Managed command hooks can still execute under explicit isolation, so manual tests first call configRequirements/read and refuse configured managed hooks/directories with MANAGED_HOOKS before creating a thread. Administrator-controlled policy remains outside application control; do not bypass it. OS keyring and managed policy are environmental prerequisites. Real OAuth/quota/model and Windows acceptance remain external verification gates; offline fixtures cannot establish them.

## Docker/VPS extension

[ADR0004](../.agent/decisions/0004-docker-vps-keyring.md), [spec](../specs/002-docker-vps/spec.md) and [operations](DOCKER.md) cover the newly requested deployment surface. Multi-stage Dockerfile packages compiled CLI/production dependencies/Codex 0.180.0. One idle non-root container runs private D-Bus plus GNOME Secret Service. Compose exec launches explicit CLI commands inside that session; idle and healthcheck perform no upstream requests.

/data persists application profiles/SQLite and XDG_DATA_HOME keyring files; /tmp tmpfs holds fixed D-Bus/runtime sockets. Encrypted keyring unlock comes only from /run/secrets/keyring_password. Volume-wide flock prevents concurrent keyring daemons; per-account locks still serialize auth operations. Default browser login remains on desktop; --device-auth opts into supported ChatGPT device flow with verification URL/code rendered by CLI, preserving identity/history rules. No service API, scheduler, plaintext credential fallback or public port added. Remote VPS and real account acceptance require separate execution evidence.

## Requested web extension (supersedes CLI-only presentation above)

[ADR0005](../.agent/decisions/0005-owner-web-dashboard.md), [spec](../specs/003-web-ui/spec.md), [UI operations](WEB.md). src/web/server.ts adapts existing core through Node HTTP, static web/ assets copied to dist/web/public during build. No frontend/runtime framework; happy-dom is dev-only for DOM behavior tests after real browser control was unavailable. No fake provider flag in production.

Owner access key is an atomic private file, acquired via CLI web-token. Browser in-memory Bearer authenticates APIs; strict local Host/Origin/body/task guards and CSP protect the added surface. Cached overview is read-only; login/status/test/logout/remove are bounded ephemeral tasks, renamed/history use existing service/store. Device verification URL/code are transient authorized task data; no token/password sent into application DB.

Web entrypoint runs beside D-Bus/keyring in the same container, health checks HTTP + keyring, publication only host127.0.0.1:8787. VPS uses same-port SSH tunnel. No public deployment, multi-user service, migration or scheduler. CLI remains supported. Subsequent explicit isolated-headless permission allowed desktop/mobile rendering and interaction checks; physical devices and live account acceptance remain separate.

## Authorized VPS deployment

[Feature005](../specs/005-vps-deploy/tasks.md) and [runbook](VPS.md) record actual Ubuntu24.04 linux/amd64 deployment. Private ~/apps/quota-pilot holds immutable source releases, current symlink and manage wrapper selecting stable project quota-pilot. Per-release deploy.env pins an image and the original shared/secrets/keyring_password path; stable quota-pilot_quota-data volume retains canonical /data across recreation/upgrades. Verified health/security/HTTP401+200+403/exact assets/SQLite integrity/real unauthenticated Codex/keyring recreation and temporary same-port SSH tunnel. Existing WireGuard unchanged. No application contract/schema change; real OAuth/model/host reboot/previous-release rollback remain untested.

## Explicit public HTTPS origin

[Feature006](../specs/006-domain-https/tasks.md), [ADR0006](../.agent/decisions/0006-public-https-origin.md) and [HTTPS runbook](HTTPS.md) add user-authorized quota.example.com. Optional GPT_QUOTA_WEB_ORIGIN is parsed once as an exact canonical HTTPS origin; incoming Host selects the permitted public origin or existing localhost/port origin. Origin and fetch metadata remain enforced; forwarded headers never select authority. Default local behavior and owner auth remain unchanged, with no provider/schema/npm dependency changes.

Explicit compose.https.yaml adds Caddy on the same private Docker network; only proxy publishes80/443, HTTP redirects to HTTPS, app8787 remains loopback. Proxy has read-only root/config, only NET_BIND_SERVICE capability, separate persistent certificate/config volumes and no Docker socket/access log. Manage wrapper adds the HTTPS override when present in selected release; old localhost release is retained as previous. DNS and publicly trusted TLS are separate acceptance gates, never inferred from healthy app or running proxy.

## Local managed browser login (feature008)

User-requested web flow now passes deviceAuth=false to existing AccountService/CodexProvider and sends Codex-generated authUrl through the same owner-authenticated transient task. Previous web device dispatch/render/copy/markup is commented, while provider/core/CLI --device-auth remains available. A root browser-login lock precedes profile creation/logout; per-profile locks and identity checks remain. HTTP409 prevents overlapping browser tasks before side effects. No custom OAuth, token parsing/export or schema change.

Explicit local compose.browser.yaml enables Node callback lifecycle in web/index: harmless container-loopback1455 reservation triggers Codex's registered1457 fallback. Host loopback1457 maps to restricted bridge1456 forwarding fixed GET callback/success paths to Codex loopback1457. Host1455/CLIProxyAPI unchanged. Codex owns PKCE/state/exchange/keyring/refresh. Standard-library bridge validates Host/path/method/size, drops credential headers, no access logs/cache/referrers, cleans listeners on shutdown. manage-local selects base+browser override/context/project; base/VPS config is not auto-modified or redeployed. Real source-backed Codex URL/negative-callback tests prove transport, not account grant success.

## Login completion recovery (feature009)

The web task UUID is validated and committed as attemptId in the existing login history event, atomically with authenticated identity metadata. Store.completedLogin uses an exact parameterized history/account join; missing or failed RAM tasks recover only that committed attempt while the account remains authenticated. Unknown/uncommitted/legacy attempts never infer success from another account. Polling remains local DB-only, with no OAuth secrets or schema migration.

UI closes the login dialog after confirmed authentication, then starts one quota-only status task for that account. Authentication and overview/quota errors are separate; missing windows remain N/A. Lock generation prevents stale continuation/DOM updates; UI lock/reload may stop the quota step, allowing manual status later. No model request, retry or fallback is introduced.

Quota card presentation: progress value and primary label use normalized remainingPercent (100% means full green bar); secondary text keeps usedPercent. Unknown source fields remain N/A.

## Scheduled model tests (feature010)

SQLite schema version3 adds schedules metadata including the selected IANA timezone with a foreign-key account UUID. The web server starts an unref one-second scheduler. It claims due records atomically, skips records older than one minute, pauses unauthenticated accounts, and invokes existing AccountService.test under the normal per-account lock. One-time schedules disable; daily schedules advance one local calendar day in the selected timezone. CRUD is owner-authenticated and the UI is limited to date/time, one-time default, daily or weekly recurrence; no arbitrary prompts or provider APIs are introduced.

The schedule recurrence column is schema version4 compatible: legacy `repeatDaily` rows map to `once` or `daily`, while `repeatWeekly` stores the new weekly choice. Weekly next runs advance seven local calendar days in the schedule timezone.
