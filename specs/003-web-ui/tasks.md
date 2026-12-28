# Web UI checklist — authoritative

2026-12-27: implementation/API/automated gates and authorized VPS deployment complete; acceptance **PARTIAL** pending live account and physical-device/native-platform gates. [Spec](spec.md), [plan](plan.md), [usage](../../docs/WEB.md), [handoff](../../.agent/handoff.md).

| ID | Status | Acceptance / objective | Depends on | Files / actual evidence |
|---|---|---|---|---|
| W01 | DONE | Inspect rules/source/callers/history; spec/plan/ADR before code | — | Original SPEC/core/CLI preserved; no Git HEAD; memory recall0 |
| W02 | DONE | Atomic private owner key, authenticated bounded HTTP/tasks adapter over core | W01 | src/web/CLI; key persistence/concurrency/unicode/symlink tests; HTTP Host/Origin/JSON/body/queue/auth tests pass |
| W03 | DONE | Responsive HTML/CSS/JS dashboard and connected account/device-auth/quota/test/history flows | W02 | web assets; 7 isolated DOM behavior tests pass, including XSS-safe text and no test before confirmation; visual gate is W07 |
| W04 | DONE | Build static assets; Docker web/loopback-only port/health, preserve CLI/keyring | W02,W03 | copy-web/Docker/Compose; actual web root+401/200 owner-key and keyring/container assertions pass |
| W05 | DONE | Required automated checks and runtime integration evidence | W04 | build/lint/typecheck pass; unit41/41; integration60/60 incl unauthenticated real local Codex smoke; Docker suite pass Linux ARM64; audit0 |
| W06 | DONE | Source self-review/docs/context/handoff/task update and cleanup | W05 | WEB/DOCKER/SECURITY/ARCHITECTURE/README, .agent context/handoff; temporary server/root/resources and 47 task-owned cache IDs removed; builder0B |
| W07 | BLOCKED | Live device OAuth/two-account quota/model and user's VPS/native platform acceptance | W06 | Headless desktop/mobile captured; user's VPS native amd64 health/auth/assets/Codex/persistence verified in feature005. Physical devices/native Windows and interactive real account remain unverified |

## Evidence/limits

- Current feature003-web-ui; old Phase1/Docker tasks preserved as history. UI/API/Docker use same real core/store/provider; no fake provider flag in production.
- New runtime deps: none. happy-dom21.0.4 is dev-only to test DOM after browser access failed. No screenshot or pixel/mobile pass claimed. No alternate UI-automation permission bypass attempted.
- Final unit41 + integration60 =101 passing tests; real smoke uses no auth/inference. Docker suite exercised actual web+keyring startup, loopback-only publication, owner auth, Linux Codex preflight, encrypted item/SQLite recreation, wrong/missing secret/singleton and cleanup.
- Fingerprint over48 source/test/web/script/Docker/config files: 7a421ad02fcaeaa400e4a559c99a9d0928f3dcc3f47f9496bc399b7e1ed63793. No Git revision available.
- Source self-review only, not independent application-code review. No production account/model request/public deployment/global settings changed. Task-owned containers/volumes/images removed; scoped47 cache records reclaimed1.655GB, builder now0B; prior user cleanup preference preserved.

- Subsequent screenshot request: after explicit permission for isolated Chromium headless, real rendering captured at1440px desktop and390px mobile with no horizontal overflow or page JavaScript errors. Images in docs/screenshots; synthetic data only. Earlier lack of browser screenshots is superseded by this evidence, while live/physical-device gates remain.
