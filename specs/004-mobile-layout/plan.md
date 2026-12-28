# Mobile layout plan

Use surgical-patch skill: narrow presentation layer only. Read all page/JS handlers, mobile CSS, DOM tests, prior screenshot evidence/instructions/handoff. AgentMemory scoped recall returned0; no canonical session scope for writes. Current Spec Kit feature004-mobile-layout.

Before source edits: preserve current web assets in a task-owned temp directory; start same disposable preview fixture and capture1440px desktop baseline. Then add hidden-by-default mobile app bar/nav/history label, reuse existing action handlers, introduce quota value/caption spans without changing desktop text flow. Replace old <=620/380 shrunken-desktop rules with <=700 reflow: hide sidebar/marketing desktop banner, full-width workspace, consolidated stats, search-first filters, two quota panels, touch-friendly footer actions, mobile bottom-sheet dialogs and safe areas.

Affected callers: existing add/guide/lock/render quota handlers and account-card template; new mobile controls reuse those handlers, no API/core change. Existing DOM selectors/text assertions must remain valid. No package dependency growth; temporary playwright-core outside repository for already-authorized isolated headless verification.

Verify build/lint/typecheck + focused web-ui DOM tests, then real browser desktop pixel match and mobile dimensions/interactions/screenshots. Expand only on evidence of regression. Review actual frontend changes, update WEB guide/screenshot gallery/context/tasks/handoff. Cleanup only task-owned preview/browser/profile/package resources; do not build Docker or mutate user data.
