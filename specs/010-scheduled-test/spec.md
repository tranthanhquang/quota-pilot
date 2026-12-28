# Scheduled model test

## Scope
Add an explicit owner-configured schedule from each account's three-dot menu. A schedule targets exactly one authenticated account and runs the existing `AccountService.test` operation, so it sends one real fixed test request and reads quota before/after.

## Behavior
- Default is one-time; user may select daily recurrence.
- Date/time input is interpreted as múi giờ được chọn trong danh sách, mặc định `Asia/Ho_Chi_Minh (UTC+7)`.
- Schedule is persisted in SQLite and survives web/container restart.
- Scheduler executes due jobs once, uses the existing per-account lock, and records the existing normalized `test_request` history.
- A one-time schedule disables after execution. A daily schedule advances by one day.
- Jobs missed by more than one minute are skipped and advanced; the system does not run a burst of catch-up requests.
- If the account is not authenticated at execution time, the schedule is disabled with safe `AUTH` status and no provider request.
- User can list and delete schedules from the same dialog.

## Non-goals
No arbitrary prompt, provider fallback, retry loop, notification, VPS deployment, cron expression, weekly recurrence, or quota manipulation.

## Acceptance
A schedule can be created/listed/deleted through owner-authenticated API and UI; date conversion is correct; one-time/daily/pause behavior is covered by tests; build/lint/typecheck and focused integration tests pass; existing accounts/credentials/history remain intact during local Docker update.

## Timezone selection

The schedule form exposes a timezone selector. `Asia/Ho_Chi_Minh (UTC+7)` is selected by default; each schedule stores its selected IANA timezone. Daily recurrence advances the local calendar day in that timezone before converting to UTC, so timezone offsets and daylight-saving changes are handled by the runtime.

## Recurrence choices

The form uses one selected card among `once`, `daily` and `weekly`, with `once` as default. Weekly recurrence derives the weekday from the selected date, changes the date control to a weekday selector, and retains the selected local time.
