# Data model

Accounts: local UUID PK, unique validated alias, nullable providerUserId/email/plan; pending/authenticated/expired/logged_out status and ISO login/check/success timestamps. Stable profile path derives only from UUID. Aliases cannot collide with IDs. Known identity cannot be replaced.

Snapshots: integer PK, account FK, checkedAt, normalized JSON windows (5h/week nullable usage/duration/reset). History: PK, FK, kind, createdAt, allowlisted JSON. Tests contain normalized before/after/comparison/safe outcome; no credentials, OAuth URLs, raw RPC/error text or arbitrary prompt. Reset changes have typed events.

Schema version 1, foreign keys, WAL, busy timeout and transactions. Logout keeps history; explicit remove cascades only after provider logout. Exclusive profile locks serialize mutations; stale locks require manual verification, never automatic stealing.
