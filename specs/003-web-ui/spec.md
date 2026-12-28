# Web UI for GPT Quota Manager

User request: add HTML website UI to operate existing project. Preserve original SPEC, CLI and Docker functionality. Single-owner local/VPS dashboard, Vietnamese, desktop/mobile; no multi-user SaaS or public internet deployment assumed.

Acceptance:
1. Real connected UI for cached account/quota overview, search/auth filters, add/relogin via supported device-code login, rename, explicit quota refresh, manual test comparison, history, confirmed logout/remove. No fabricated accounts/quota or automatic model requests.
2. Existing AccountService/Store/CodexProvider are reused. Read dashboard from local cache only; remote operations require user clicks. Async task polling only reads local task state. Explicit account UUID, locks and safe error semantics preserved.
3. Web API requires random persistent admin access key stored separately in private data root, obtained via explicit CLI web-token command. Never put key in URL/log/build/env or browser persistent storage. Same-origin/Host protections, bounded JSON body/task queue, safe error output, security headers/CSP and text-only rendering for untrusted data. Destructive/test operations require affirmative confirmation.
4. Local npm run web binds 127.0.0.1:8787 by default. Docker runs web process in existing keyring session and publishes only 127.0.0.1:8787; VPS browser access uses SSH tunnel. Existing CLI still usable via compose exec. No plaintext ChatGPT credential fallback, public proxy/domain/TLS/config changes or arbitrary prompts.
5. Responsive accessible UI: labelled controls, keyboard/native dialogs, focus states, live notifications, loading/empty/error/N/A states; desktop/mobile visual inspection. Device code only transiently visible in authenticated UI, not persisted in history.
6. Build/lint/typecheck/unit/integration and focused web API tests pass; browser exercise connected UI with explicit synthetic test provider/data, never production fake mode. Actual Docker runtime and web/access protection checked where possible; test-only resources cleaned, honoring prior local image/cache removal preference.
7. Update docs/architecture/security/ADR/Spec Kit tasks/handoff/context. Real device OAuth/quota/model on user's VPS remain unverified unless actually performed.

Non-goals: scheduler, charts/export/multi-user login, public website deployment, arbitrary model prompts, automatic retry/provider switch, altering global auth/provider settings or copying real credentials into tests.
