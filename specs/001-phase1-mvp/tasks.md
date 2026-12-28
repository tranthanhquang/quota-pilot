# Phase 1 checklist — authoritative

Status at 2026-12-27: implementation/local gates complete, release **PARTIAL**. See [acceptance](spec.md) and the repository CI for public verification evidence.

| ID | Status | Acceptance / objective | Dependencies | Files / actual evidence |
|---|---|---|---|---|
| T01 | DONE | Full SPEC/rules/discovery, official source/schema, architecture/ADRs/spec/plan before source | — | docs, 3 ADRs, research, generated 0.180.0 protocol; independent read-only research |
| T02 | DONE | npm/strict TS/config/private paths/safe errors | T01 | package+lock, src/config/security/utils/types; build/typecheck/lint pass |
| T03 | DONE | SQLite metadata/history, transactions, locks | T02 | storage/security; real SQLite rollback/reopen/isolation/lock/symlink tests pass |
| T04 | DONE | JSONL provider/browser-auth contract/keyring policy/quota/fail-closed no-tool test | T02 | providers; spawned fixtures + real unauthenticated config/account smoke pass; live auth is T09 |
| T05 | DONE | Core identity/lifecycle/snapshot/comparison/error persistence | T03,T04 | core; selected profile, identity mismatch, partial post-read, no retry/fallback tests pass |
| T06 | DONE | CLI/confirmation/N/A/doctor and Windows shim adapter | T05 | cli/diagnostics/command; compiled CLI integration and command-construction unit check pass; native Windows is T09 |
| T07 | DONE | Unit/integration, CI matrix, README Windows/macOS, SECURITY | T06 | 25 unit + 45 integration with real smoke passed on macOS; CI configured only |
| T08 | DONE | Required gates, source/diff self-review, context/handoff | T07 | build/lint/typecheck exit 0; unit 25/25; integration 45/45; npm audit 0; handoff/context updated |
| T09 | BLOCKED | Live OAuth, real keyring persistence, two-account quota/inference, native Windows and manual macOS acceptance | T08 | Needs interactive authorized profiles and Windows execution. No credentials copied or results simulated. Next: quickstart.md |

## Progress history

- Baseline: no application/build/tests/Git repository. T01 design recorded before source.
- Implemented T02–T07. Runtime smoke rejected built-in provider retry overrides; removed them. Offline integration caught upstream-error priority bug; corrected it. Final review fixed Windows npm shim invocation/child cleanup and added command-construction test.
- Final local verification complete: 70 tests total including one opt-in real Codex unauthenticated smoke; all five requested gates pass. Native Windows, live OAuth/quota/model and real keyring login remain unverified.
- AgentMemory scoped recall/profile/session checks found no confirmed project/session identity; remote persistence skipped, knowledge saved in repository. No commit/push/deploy/global config change. FR-08/Phase 2 remain out of Phase 1.
