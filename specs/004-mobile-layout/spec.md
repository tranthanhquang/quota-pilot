# Mobile-specific layout redesign

2026-12-27 user accepted the desktop website, rejected phone presentation as a shrunken desktop and requested a real mobile layout. Existing mobile screenshot is evidence: a58px sidebar consumes screen width, 3 narrow stats, vertically repeated desktop quota rows, small inline actions and centered desktop dialogs. No Git repository/HEAD; preserve working files.

Acceptance:
1. At <=700px use full screen content with compact mobile app bar and fixed bottom navigation; no shrunken sidebar. Add account/guide/lock remain reachable with labelled44px touch targets and safe-area spacing.
2. Redistribute stats into a mobile summary, place search before accessible filter chips, and reorganize account quota5h/week into side-by-side panels. Prioritize quota check, then manual test/history with clear touch-friendly actions. N/A/auth/plan/progress semantics unchanged.
3. Account/confirmation/history dialogs become bottom sheets on phone with scrollable content, reachable close/confirm controls,16px inputs and no horizontal overflow. Existing confirmation/auth/device flow preserved.
4. Desktop >=701px retains existing approved presentation/behavior; compare before/after real Chromium screenshot at1440px from same fixture/data and viewport, with exact pixel equality where feasible. No backend/API/auth/storage/Docker change or new dependency.
5. Verify real headless mobile at320/360/390/430/700px and landscape, no page overflow, quota panels side-by-side, search-first order, hit target and bottom-sheet constraints, keyboard focus, bottom nav/add/guide/lock, filter/history/confirmation. Capture updated mobile screenshots with synthetic data only.
6. Focused DOM tests + build/lint/typecheck and relevant browser checks pass. Do not rerun backend/Docker suite without wider changes. Docs/tasks/handoff updated, preview/profile/packages cleaned; no real account/model requests.

Headless rendering authorized previously by the user for this app; use fresh isolated profile, no existing browser profile or external requests. Physical mobile device/Safari and live OAuth are outside available verification.
