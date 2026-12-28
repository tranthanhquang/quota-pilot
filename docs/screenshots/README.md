# UI screenshots — synthetic English quota states — 2026-12-28

Actual screenshots of the running app, not generated mockups. Captured using an isolated Chromium headless profile after explicit user authorization. Existing browser profiles/accounts were not accessed. The disposable tests/fixtures/web-preview.mjs server supplies clearly synthetic profiles and quota states; no OpenAI/model traffic was allowed.

- [Access screen](01-access.png)
- [Desktop account dashboard](02-dashboard.png), viewport1440px, full-page.
- [Device-code connection dialog](03-connect-account.png), synthetic TEST code, no actual login.
- [Mobile dashboard](04-mobile.png), viewport390px, full-page, no horizontal overflow.
- [English quota colors — desktop](10-english-quota-colors-desktop.png), viewport1440px, full-page synthetic green/amber/red cards.
- [English quota colors — mobile](11-english-quota-colors-mobile.png), viewport390px, full-page synthetic green/amber/red cards.

Headless page reported no JavaScript errors during capture. Desktop scroll width1440 equals viewport1440; mobile scroll width390 equals viewport390. These are real Chromium renderings at simulated viewports, not physical mobile-device or live ChatGPT acceptance. All temporary browser/package/server/data resources cleaned; screenshots retained as requested.

## Mobile layout redesign — 2026-12-27

Desktop approved by the user stays unchanged. Phone layout is redesigned: full-width content, compact app bar, bottom navigation, redistributed stats/search/filter, two quota panels, prominent quota action and full-width bottom sheets.

- [Mobile overview,390×844 viewport](04-mobile.png) — replaces the earlier shrunken-desktop screenshot.
- [Wider mobile page,430px](05-mobile-wide.png) — full-page capture; fixed navigation appears at the viewport position in a long screenshot.
- [Mobile test confirmation sheet](06-mobile-confirm.png).
- [Mobile device-code sheet](07-mobile-connect.png), synthetic TEST code only.
- [Mobile full page,390px](08-mobile-full.png) — fixed navigation appears at its viewport position.
- [Mobile account actions](09-mobile-account.png), scrolled viewport showing full card/actions.

Real isolated headless Chromium verified widths320/360/390/430/700/701/844 without horizontal page overflow; <=700 has hidden sidebar, two quota panels on one row, search before filters and main targets>=44px. Touch landscape844×390 also uses phone navigation. Dialogs bottom-align at320/390, inputs16px, initial keyboard focus enters native dialog and Escape closes it. Guide/filter/search/history/confirmation/device/login/lock tested with synthetic provider only; no page JavaScript errors observed.

Desktop1440px screenshot is byte-identical to pre-edit HTML/CSS/JS rendered with exactly the same frozen synthetic account response. An initial comparison against an earlier capture after a test login added an account was rejected as invalid comparison data; the final comparison freezes identical data for both versions. No desktop screenshot was replaced. Physical mobile/Safari/live OAuth remains outside these checks.


## English quota color capture — 2026-12-28

The latest captures use three synthetic authenticated accounts: `healthy` (86%/88% remaining, green), `warning` (60%/54%, amber), and `exhausted` (0%/0%, pastel red). The English preference is selected before capture. The exhausted state keeps a visible pastel-red track even when the progress value is zero.

- [Desktop full page, 1440px](10-english-quota-colors-desktop.png)
- [Mobile full page, 390px](11-english-quota-colors-mobile.png)

No real account, token, OAuth flow, model request or VPS data was used.
