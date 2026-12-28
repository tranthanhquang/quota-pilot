# Implementation Plan — Phase 1

Date: 2026-12-27. Feature identifier 001-phase1-mvp; no Git branch/revision exists. [Spec](spec.md), [research](research.md), [architecture](../../docs/ARCHITECTURE.md), [ADRs](../../.agent/decisions/).

## Technical context and gates

Strict ESM TypeScript, Node >=22.16, npm, Commander/Zod/Pino/Vitest, node:sqlite. Windows/macOS/Linux local CLI; Codex 0.180.0 prerequisite. Small local multi-account workload; no daemon/infrastructure. Constitution is a template; AGENTS.md governs. Pre/post-design gates: official-source evidence, keyring-only auth, stable isolation, no inherited tools/project, no retries/fallback, safe logs, meaningful tests and honest external gates. Design passes; runtime acceptance pending.

## Ordered tasks

1. Record architecture/ADRs/spec/research/plan/checklist before source edits.
2. npm/TypeScript/lint/test/build scaffold, paths/privacy/errors.
3. SQLite accounts/history/snapshots, parameters, transactions and per-account locks.
4. JSONL RPC/process lifecycle, allowlisted environment, private config and boundary validation.
5. Provider browser auth/logout/account/quota/tool-free test, identity and acknowledgement checks.
6. Core lifecycle, snapshots, reset events, comparison and safe partial failures.
7. CLI commands, confirmation, N/A presentation, doctor and cleanup.
8. Unit/integration tests with real SQLite/spawned transport, CI matrix and Windows/macOS README/security guide.
9. Run required gates, review actual source, reconcile checklist/context/handoff/memory. Keep release PARTIAL if live/platform gates remain.

## Scope, risks and rollback

New files reach CLI/core/providers/storage/security/config/types/utils, tests/fixtures, npm scripts/bin, tsconfig, lint/CI and docs. No existing callers to migrate. Preserve SPEC/AGENTS/CLAUDE and existing automation. No destructive migration, deployment, commit or publishing. Risks: experimental schema, unavailable keyring, managed hooks, identity mismatch, partial reads, concurrent commands, raw errors. Mitigate via acknowledgement, validation, locks, bounded deadlines, allowlisted metadata/errors and transactions. Rollback by uninstalling app; retain metadata/credentials until explicit confirmed logout/remove.

## Verification

npm run build; npm run lint; npm run typecheck; npm run test:unit; npm run test:integration. New application/auth/storage boundaries justify both full test groups. Real unauthenticated Codex smoke uses disposable home and no inference/global credentials. Interactive OAuth/two-account/quota/model and Windows execution remain manual gates. No configured CI run is claimed executed.
