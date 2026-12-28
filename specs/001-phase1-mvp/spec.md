# Phase 1 MVP implementation specification

Source of business requirements: [SPEC](../../docs/SPEC.md). Original SPEC remains unchanged.

## Acceptance criteria

1. gpt-quota implements login, accounts, alias, status (--account or --all), test (--account), history, logout, doctor and explicit confirmed remove. No implicit account selection/fallback.
2. Supported browser OAuth, permanent independent profiles, OS keyring only, bounded login/cancel; relogin preserves history/local ID and rejects identity replacement.
3. SQLite stores metadata, normalized snapshots and typed history only; parameterized SQL, transactions, validated aliases/UUIDs, private directories and per-account lock.
4. Schema-validated upstream percentages, known window durations, N/A for absent data, reset ISO/countdown/update time. Clock expiry never establishes recovered quota.
5. Manual test verifies identity, isolated tool-free ephemeral acknowledgement, then sends one fixed harmless turn. Before/after comparison includes reset changes and partial failures. Successful timestamp only on actual completed turn. No retries/fallback/project access.
6. History includes quota checks, comparisons, reset changes, auth/rate errors. Logout confirmation and default history retention. Remove deletes metadata only after credentials logout succeeds.
7. Safe actionable 401/403/429/5xx, timeout, invalid account, malformed protocol and unsupported quota errors; no raw child stderr or credentials.
8. Run build/lint/typecheck/unit/integration and record actual results. Offline tests use explicit fixtures, real SQLite and spawned transport. Real OAuth/two-account/model and Windows runtime are separate acceptance gates and may remain BLOCKED.

Non-goals: FR-08 scheduler/daemon, Phase 2, quota/reset-credit mutation, custom OAuth, API keys, arbitrary prompt execution, background inference.
