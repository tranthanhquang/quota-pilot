# Plan

1. Extend SQLite with a versioned schedules table and safe CRUD/claim operations.
2. Add a one-second unref scheduler that claims due work, skips stale jobs, pauses unauthenticated accounts, and calls the existing test service exactly once.
3. Add owner-authenticated schedule API and three-dot dialog with one-time default/daily radio.
4. Add storage/scheduler/HTTP/DOM regression tests and run build, lint, typecheck and focused suite.
5. Update local Docker once under lock/data guard; verify health/assets/data preservation and document limits.
