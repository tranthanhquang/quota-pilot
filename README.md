<div align="center">

<img src="web/logo.svg" alt="Quota Pilot" width="300">

# Quota Pilot · GPT Quota Manager

Manage Codex accounts, understand quota, and schedule deliberate test requests.

Quản lý tài khoản Codex, theo dõi quota và đặt lịch kiểm thử có chủ đích.

**[English](#english) · [Tiếng Việt](#tieng-viet) · [Screenshots](#preview) · [Architecture](#architecture)**

[![CI](https://github.com/tranthanhquang/quota-pilot/actions/workflows/ci.yml/badge.svg)](https://github.com/tranthanhquang/quota-pilot/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Docker](https://img.shields.io/badge/Docker-ready-2496ED?logo=docker&logoColor=white)](docs/DOCKER.md)

Docker · CLI + Web · SQLite · OS keyring · English / Tiếng Việt · Light / Dark

</div>

> **Status:** implemented and tested locally; provider contracts are experimental. See known limitations before relying on unattended schedules.
>
> **Before publication:** no root license file is present. Choose and add a license before releasing the repository as open source.

<a id="preview"></a>
## Preview / Giao diện

<table>
<tr><th>English desktop · quota colors</th><th>English mobile · quota colors</th></tr>
<tr>
<td><img src="docs/screenshots/10-english-quota-colors-desktop.png" alt="English desktop dashboard with synthetic green, amber and red quota states" width="640"></td>
<td><img src="docs/screenshots/11-english-quota-colors-mobile.png" alt="English mobile dashboard with synthetic green, amber and red quota states" width="230"></td>
</tr>
</table>

These screenshots use **synthetic accounts only** and show the three quota states: green (81–100% remaining), amber (15–80%), and pastel red (0–14%). [Capture details and gallery](docs/screenshots/README.md).

Ảnh dùng **tài khoản giả lập**, hiển thị đủ ba trạng thái quota: xanh (còn 81–100%), vàng (15–80%) và đỏ pastel (0–14%).

<a id="english"></a>
## English

[Install](#en-install) · [Use](#en-use) · [Schedules](#en-schedules) · [CLI](#en-cli) · [VPS](#en-vps) · [Maintenance](#en-maintenance) · [Security](#en-security) · [Troubleshooting](#en-help) · [Development](#en-dev)

### What it does

Quota Pilot manages independent Codex profiles for your ChatGPT accounts. Codex CLI handles sign-in and credentials.

| Operation | Behavior | Model request? |
|---|---|---|
| Open dashboard / Reload list | Read cached account and quota data | No |
| Check quota | Read current quota through Codex | No |
| Automatic quota refresh | Browser reads verified accounts on a 60-second quiet timer while dashboard is unlocked; each completed automatic or manual quota response resets the timer | No |
| Sign in | Browser OAuth; UI reads quota once afterward | No |
| Test | Fixed test turn; compare quota before/after | **Yes** |
| Scheduled test | Same test for the selected account | **Yes** |
| Rename / History | Manage/read local metadata | No |

Bars show **remaining capacity**: 100% fills the bar; 0% leaves it empty. Missing data stays `N/A`. Reset times come from OpenAI. The app cannot reset quota, guarantee a new five-hour window, or guarantee exactly 1% consumption. There is no automatic account/provider fallback.

<a id="en-install"></a>
### 1. Install locally — Docker recommended

**Requirements:** Git or a source ZIP, Docker with Compose v2+, and a ChatGPT account with Codex access. These commands use a macOS/Linux shell. Windows users can use Docker Desktop with a Linux shell or [native Node.js mode](#en-native).

**Get the source.** Replace the URL below with the actual repository clone URL. With a ZIP, extract it and enter its root folder instead.

~~~bash
git clone REPLACE_WITH_REPOSITORY_URL quota-pilot
cd quota-pilot
docker compose version
~~~

**Create the keyring secret once — new installations only.**

~~~bash
install -d -m 700 secrets
(umask 077; set -C; openssl rand -hex 32 > secrets/keyring_password)
chmod 444 secrets/keyring_password
~~~

If the file already exists, creation refuses to overwrite it: **reuse the original**. Never generate a new secret for an existing data volume. The private parent directory protects it on the host; the container can read its mounted copy.

**Define the local shortcut** in the repository root. Repeat this when opening a new terminal:

~~~bash
qp() {
  docker compose -p quota-pilot-local \
    -f compose.yaml -f compose.browser.yaml "$@"
}
~~~

This uses your current Docker context and enables the browser callback. Existing installations must keep their original project name. The supplied `./manage-local` helper instead pins **OrbStack** and `quota-pilot-local`; use it only for that setup.

**Build, start, and get the web key.**

~~~bash
qp config --quiet
qp build
qp up -d --no-build --wait --wait-timeout 90
qp ps
qp exec quota gpt-quota web-token
~~~

Open **http://localhost:8787**, paste the key, and choose **Open workspace**.

Expected result: `quota` is `healthy` and the dashboard opens. Docker includes Node.js, Codex CLI `0.180.0` and a private keyring; no host Node.js installation is needed. Health is not proof of an OpenAI sign-in.

<a id="en-use"></a>
### 2. Connect and use an account

1. Choose **Add account** and enter an alias such as `personal`.
2. Continue with OpenAI and open the **fresh** Codex-generated link.
3. Finish consent in a browser on the **same computer running Docker**.
4. Return to the dashboard. After authentication, the UI reads quota once.

Local Docker publishes loopback `8787` and callback `1457` only. Another device or an occupied callback port needs separate configuration: [browser login guide](docs/BROWSER-LOGIN.md).

| Control | Purpose |
|---|---|
| **Check quota** | Refresh quota without a model turn |
| **Test** | Confirm and send a real test request |
| **⋯** | Rename, reconnect, schedule, history, logout/remove |
| **Workspace** | English / Tiếng Việt and Light / Dark |
| **Lock** | Clear the owner key from tab memory |

A fresh browser defaults to **English + Light**; saved choices take precedence. Some dialogs/server messages still contain Vietnamese. localStorage holds appearance preferences, not credentials.

<a id="en-schedules"></a>
### 3. Schedule a test

Open **⋯ → Schedule test** on the chosen account.

| Mode | Select | Behavior |
|---|---|---|
| Once — default | Date + time | One occurrence |
| Daily | Time | Date hidden; UI calculates the initial date |
| Weekly | Weekday + time | Initial weekday derived from the chosen date |

Choose a timezone; default is **Asia/Ho_Chi_Minh (UTC+7)**. Save and check the schedule appears in the list. Delete it in the same dialog to stop future occurrences.

**Keep the computer awake and Docker running.** Closing the browser does not stop scheduling. Jobs more than one minute late are skipped instead of replayed in bulk. An unauthenticated account at execution time disables its schedule.

These are real quota-consuming tests. Saving a schedule is not proof that a future upstream request will succeed: authentication, network, policy and Codex availability still apply.

<a id="en-cli"></a>
### 4. Use the CLI

Use `exec` to share the running container's keyring:

~~~bash
qp exec quota gpt-quota accounts
qp exec quota gpt-quota status --account personal
qp exec quota gpt-quota status --all
qp exec quota gpt-quota history --account personal --limit 50
qp exec quota gpt-quota alias personal main
~~~

These commands send a test or change authentication/data:

~~~bash
qp exec quota gpt-quota test --account main
qp exec quota gpt-quota login --account main
qp exec quota gpt-quota logout --account main
qp exec quota gpt-quota remove --account main
~~~

`login --account` signs out the selected profile first and enforces its saved identity. `logout` retains history; `remove` deletes selected metadata/history after sign-out. Logout/remove ask for confirmation; `--yes` is available for deliberate scripts.

Do not use `docker compose run` for daily commands: another container cannot own the same keyring volume.

<a id="en-native"></a>
### Alternative: native Node.js

Requirements: **Node.js ≥22.16**, npm, Codex `0.180.0`, and an unlocked OS credential store: macOS Keychain, Windows Credential Manager, or Linux Secret Service + session D-Bus.

~~~bash
npm ci
npm install --global @openai/codex@0.180.0
npm run build
node dist/cli/index.js doctor
npm run web
~~~

In a second terminal:

~~~bash
node dist/cli/index.js web-token
~~~

Open http://localhost:8787. Native CLI examples:

~~~bash
node dist/cli/index.js login --alias personal
node dist/cli/index.js status --account personal
node dist/cli/index.js history --account personal
~~~

No global `gpt-quota` command is required. In PowerShell use `node .\dist\cli\index.js`; use `npm.cmd` if npm's PowerShell shim is blocked. Native Windows acceptance remains unverified. Set a private `GPT_QUOTA_HOME` **before login**, if needed, and use the same value for CLI and web.

<a id="en-vps"></a>
### VPS: install source with Docker

The website can run on a VPS; OpenAI must also allow that VPS's source network. Local browser callback is **not** a public domain OAuth callback. Remote browser OAuth requires separately configured forwarding.

**New VPS:**

1. Install Docker Engine + Compose v2; clone/download source into a private app directory.
2. Create the original secret using the [installation steps](#en-install).
3. Run **base Compose only**, keeping a stable project name:

~~~bash
docker compose -p quota-pilot -f compose.yaml config --quiet
docker compose -p quota-pilot -f compose.yaml build
docker compose -p quota-pilot -f compose.yaml up -d --no-build --wait --wait-timeout 90
docker compose -p quota-pilot -f compose.yaml exec quota gpt-quota web-token
~~~

4. On your personal computer, keep this tunnel running:

~~~bash
ssh -N -o ExitOnForwardFailure=yes \
  -L 127.0.0.1:8787:127.0.0.1:8787 user@YOUR_VPS
~~~

Open **http://localhost:8787** and enter the **VPS** key. Keep port `8787` private.

**Browser OAuth on a VPS through an SSH callback tunnel:** the redirect URI remains Codex's registered loopback callback (`http://127.0.0.1:1457/auth/callback`). Do not replace it with `http://VPS_IP:1457` or expose port `1457` publicly. Enable the browser callback override from the same release, then restart the app while no login or test is running:

~~~bash
docker compose -p quota-pilot \
  --env-file /path/to/release/deploy.env \
  -f /path/to/release/compose.yaml \
  -f /path/to/release/compose.browser.yaml \
  up -d --no-build --wait --wait-timeout 90
~~~

For the release-based layout described in [`docs/VPS.md`](docs/VPS.md), replace `/path/to/release` with the current release automatically:

~~~bash
release=$(readlink -f ~/apps/quota-pilot/current)
docker compose -p quota-pilot \
  --env-file "$release/deploy.env" \
  -f "$release/compose.yaml" \
  -f "$release/compose.browser.yaml" \
  up -d --no-build --wait --wait-timeout 90
~~~

From your personal computer, forward both the dashboard and the registered callback port:

~~~bash
ssh -N -o ExitOnForwardFailure=yes \
  -L 127.0.0.1:8787:127.0.0.1:8787 \
  -L 127.0.0.1:1457:127.0.0.1:1457 user@YOUR_VPS
~~~

Keep this terminal open, open **http://localhost:8787**, and start **Continue with OpenAI**. OpenAI sends the callback to your local loopback; SSH forwards it to Codex on the VPS. Port `1457` must be free on your computer and remains private. This does not bypass OpenAI source-network or regional policy; if the VPS is rejected upstream, use an allowed source network or the local Docker setup.

**Optional `./manage` wrapper** for this simple source-root VPS layout:

~~~bash
cat > manage <<'SH'
#!/bin/sh
set -eu
base=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
exec docker compose -p quota-pilot -f "$base/compose.yaml" "$@"
SH
chmod 700 manage
./manage ps
./manage exec quota gpt-quota web-token
~~~

On an **existing release-based deployment**, retain its original `manage` wrapper, secret, project and volumes. Do not overwrite it with this simpler wrapper: follow the [VPS release/rollback runbook](docs/VPS.md).

Headless login via CLI, when workspace/account/network policy allows it:

~~~bash
./manage exec quota gpt-quota login --device-auth --alias server
~~~

A deployment has returned `unsupported_country_region_territory`. Website health or a different login UI does not fix upstream access policy: [troubleshooting](docs/LOGIN-TROUBLESHOOTING.md).

**HTTPS:** `compose.https.yaml` and `docker/Caddyfile` contain an instance-specific example domain. Change **both** to your own domain, set DNS and allow `80/443`. `GPT_QUOTA_WEB_ORIGIN` must match the exact HTTPS origin. See [HTTPS guide](docs/HTTPS.md); do not use its existing domain unchanged.

<a id="en-maintenance"></a>
### Updates, web keys and backup

Use `qp` for local Docker; `./manage` for the simple VPS layout; the original wrapper for release-based deployments.

~~~bash
qp ps
qp logs --tail 50 quota
qp exec quota gpt-quota doctor
qp exec quota gpt-quota web-token
~~~

After reviewing/obtaining new source, wait until login/test/operations finish and back up data. Then:

~~~bash
qp build
qp up -d --no-build --wait --wait-timeout 90
~~~

Refresh the browser. Review migration notes before upgrading: old images may not open new databases.

**Change the web key immediately:** pass `--rotate`, then restart so the running web process loads the new key. Existing browser sessions must unlock again.

~~~bash
qp exec quota gpt-quota web-token --rotate
qp restart quota
qp exec quota gpt-quota web-token
~~~

A key also rotates automatically when the 24-hour TTL expires. `web-token` without `--rotate` only prints the current key.

**Backup:** stop writes, then protect the named data volume and original secret in separate secure storage. For HTTPS include Caddy certificate volumes. Restore the original secret and profile paths/project mapping. [Detailed backup guide](docs/DOCKER.md#restart-nâng-cấp-và-backup).

Never delete the volume, regenerate the keyring passphrase or move authenticated profiles to fix sign-in. Host/Docker administrators remain trusted.

<a id="en-security"></a>
### Security boundaries

| Layer | Current controls |
|---|---|
| Web access | Random owner capability, private `0600` file, 24-hour TTL |
| Browser | Key in tab memory; only language/theme in localStorage |
| HTTP | Exact Host/Origin, CSP, JSON ≤4 KiB, request/header timeouts |
| Abuse controls | 120 requests/minute per socket address; `429` + `Retry-After: 60` |
| Work | 8 active / 64 transient HTTP tasks, duplicate-operation rejection and profile locks |
| Credentials | Codex-managed keyring, no credential tokens in SQLite |
| Docker | Non-root, read-only root, dropped capabilities, secret mount |

The web key differs from OpenAI access/refresh tokens and the keyring passphrase. OpenAI token refresh remains Codex-owned.

The limiter is in memory, uses socket addresses and can share one bucket behind a proxy. These controls reduce repeated clicks/application abuse; they are not multi-user auth, a WAF or volumetric DDoS protection. [Security model](docs/SECURITY.md).

<a id="en-help"></a>
### Troubleshooting and limits

| Symptom | First action |
|---|---|
| `qp: command not found` | Define `qp()` again in the repo root |
| Missing `orbstack` context | Use generic `qp` instead of `./manage-local` |
| Container unhealthy | Check `qp logs --tail 50 quota` and original secret/path/permissions |
| `401` / `TOKEN_EXPIRED` | Get web key, restart, unlock again |
| `429` / `BUSY` | Stop repeated clicks and wait; no retry loops |
| `LOGIN_BUSY` / `LOCKED` | Finish/wait for active operation; never delete a live lock |
| `N/A` quota | Choose Check quota; no model test needed just to fill the screen |
| Consent succeeded, app needs attention | Check saved status before reconnecting; [browser guide](docs/BROWSER-LOGIN.md) |
| Callback port busy | Check your own listener on `1457`; preserve unrelated services |
| Unsupported country/region | Resolve source access with OpenAI |
| Schedule missed | Check Docker/awake state, timezone, authentication and schedule status |

Known limits: experimental Codex contracts, incomplete UI translations, unverified native Windows/physical-device coverage and no fresh full token-refresh-cycle certification. Reset timestamps do not prove quota recovery.

<a id="en-dev"></a>
### Development and contributions

~~~bash
npm ci
npm run build
npm run lint
npm run typecheck
npm run test:unit
npm run test:integration
~~~

**Build before integration**; never rebuild `dist` while CLI tests are reading it. Normal tests use offline fixtures, not real OpenAI grants or model traffic.

Optional checks:

~~~bash
npm audit
npm run test:docker
GPT_QUOTA_REAL_CODEX=1 npm run test:integration
~~~

Docker tests create disposable resources. Opt-in Codex smoke is unauthenticated preflight only. In PowerShell set `$env:GPT_QUOTA_REAL_CODEX = '1'`, run the test, then remove the variable.

Run relevant checks, add focused regression tests, and update public contracts in docs. Keep secrets, OAuth/callback URLs, SSH details, database/profile data and backups out of issues/screenshots/commits. Do not publish `secret-information.md` even though it is ignored.

---

<a id="tieng-viet"></a>
## Tiếng Việt

[Cài đặt](#vi-install) · [Sử dụng](#vi-use) · [Lịch](#vi-schedules) · [CLI](#vi-cli) · [VPS](#vi-vps) · [Vận hành](#vi-maintenance) · [Bảo mật](#vi-security) · [Lỗi thường gặp](#vi-help) · [Phát triển](#vi-dev)

### Ứng dụng làm được gì?

Quota Pilot quản lý profile Codex độc lập cho từng tài khoản ChatGPT. Codex CLI phụ trách xác thực và credentials.

| Thao tác | Cách hoạt động | Request model? |
|---|---|---|
| Mở trang / Tải lại danh sách | Đọc dữ liệu đã lưu | Không |
| Kiểm tra quota | Đọc quota hiện tại qua Codex | Không |
| Tự động cập nhật quota | Browser đọc các tài khoản đã xác thực theo timer nghỉ 60 giây khi dashboard đang mở; mỗi response quota tự động hoặc thủ công hoàn tất sẽ đặt lại timer | Không |
| Đăng nhập | Browser OAuth; UI đọc quota một lần sau đó | Không |
| Kiểm thử | Turn cố định, so sánh quota trước/sau | **Có** |
| Lịch kiểm thử | Cùng phép thử, đúng tài khoản đã chọn | **Có** |
| Đổi tên / Lịch sử | Metadata cục bộ | Không |

Thanh quota hiển thị **còn lại**: 100% đầy, 0% rỗng; thiếu dữ liệu giữ `N/A`. Mốc reset do OpenAI trả về. Ứng dụng không reset quota, không bảo đảm bắt đầu cửa sổ 5 giờ hay tiêu thụ đúng 1%, không tự chuyển tài khoản/provider.

<a id="vi-install"></a>
### 1. Cài local — khuyến nghị Docker

Cần Git hoặc ZIP source, Docker với Compose v2+ và tài khoản ChatGPT có quyền Codex. Lệnh dùng shell macOS/Linux. Windows dùng Docker Desktop với Linux shell hoặc [Node.js native](#vi-native).

**Lấy source:** thay URL bằng URL clone thật; nếu dùng ZIP, giải nén và vào thư mục root.

~~~bash
git clone REPLACE_WITH_REPOSITORY_URL quota-pilot
cd quota-pilot
docker compose version
~~~

**Tạo secret mở keyring một lần — chỉ instance mới.**

~~~bash
install -d -m 700 secrets
(umask 077; set -C; openssl rand -hex 32 > secrets/keyring_password)
chmod 444 secrets/keyring_password
~~~

File tồn tại sẽ bị từ chối ghi đè: **dùng lại file gốc**. Không tạo secret mới cho volume đã có dữ liệu. Thư mục cha private bảo vệ file trên host; container đọc được mount.

**Tạo lệnh tắt local** trong root repo. Tạo lại khi mở terminal mới:

~~~bash
qp() {
  docker compose -p quota-pilot-local \
    -f compose.yaml -f compose.browser.yaml "$@"
}
~~~

Lệnh dùng Docker context hiện tại và bật callback browser. Instance cũ phải giữ project name gốc. Script `./manage-local` cố định **OrbStack** và project `quota-pilot-local`; chỉ dùng khi đúng môi trường.

**Build, chạy và lấy mã quản trị:**

~~~bash
qp config --quiet
qp build
qp up -d --no-build --wait --wait-timeout 90
qp ps
qp exec quota gpt-quota web-token
~~~

Mở **http://localhost:8787**, dán mã, chọn **Open workspace**.

Mong đợi: `quota` báo `healthy` và mở dashboard. Docker chứa Node.js, Codex `0.180.0` và keyring riêng; host không cần Node. Health không chứng minh login OpenAI.

<a id="vi-use"></a>
### 2. Kết nối và dùng tài khoản

1. **Add account**, đặt alias như `personal`.
2. Tiếp tục với OpenAI, mở link **mới** do Codex tạo.
3. Consent bằng browser trên **cùng máy chạy Docker**.
4. Quay lại dashboard; UI đọc quota một lần sau xác thực.

Docker local chỉ publish loopback `8787` và callback `1457`. Dùng thiết bị khác hoặc callback bận cần cấu hình riêng: [browser login](docs/BROWSER-LOGIN.md).

| Nút | Chức năng |
|---|---|
| **Check quota** | Cập nhật quota, không gửi turn model |
| **Test** | Xác nhận rồi gửi request thật |
| **⋯** | Đổi tên, reconnect, lịch, lịch sử, logout/remove |
| **Workspace** | English / Tiếng Việt, Light / Dark |
| **Lock** | Xóa mã quản trị khỏi tab memory |

Browser mới mặc định **English + Light**, ưu tiên lựa chọn đã lưu. Một số dialog/thông báo chưa dịch hết. localStorage lưu tùy chọn, không lưu credentials.

<a id="vi-schedules"></a>
### 3. Đặt lịch kiểm thử

Mở **⋯ → Schedule test** của đúng tài khoản.

| Chế độ | Cần chọn | Cách chạy |
|---|---|---|
| Một lần — mặc định | Ngày + giờ | Một lần đến hạn |
| Hằng ngày | Giờ | Ẩn ngày, UI tính ngày đầu tiên |
| Hằng tuần | Thứ + giờ | Ban đầu suy ra thứ từ ngày đã chọn |

Múi giờ mặc định **Asia/Ho_Chi_Minh (UTC+7)**, có thể đổi. Lưu và kiểm tra lịch xuất hiện trong danh sách. Xóa lịch ở cùng dialog để dừng lần chạy sau.

**Máy phải thức, Docker phải chạy.** Đóng browser không dừng scheduler. Lịch trễ hơn một phút bị bỏ qua, không chạy bù hàng loạt. Tài khoản chưa xác thực khi đến hạn làm lịch bị tắt.

Đây là kiểm thử thật, tiêu thụ quota. Lưu lịch không bảo đảm upstream tương lai sẽ thành công: còn phụ thuộc auth, policy, mạng và Codex.

<a id="vi-cli"></a>
### 4. Sử dụng CLI

Dùng `exec` để chia sẻ keyring của container đang chạy:

~~~bash
qp exec quota gpt-quota accounts
qp exec quota gpt-quota status --account personal
qp exec quota gpt-quota status --all
qp exec quota gpt-quota history --account personal --limit 50
qp exec quota gpt-quota alias personal main
~~~

Các lệnh gửi request/thay đổi auth/dữ liệu:

~~~bash
qp exec quota gpt-quota test --account main
qp exec quota gpt-quota login --account main
qp exec quota gpt-quota logout --account main
qp exec quota gpt-quota remove --account main
~~~

`login --account` logout profile trước, yêu cầu đúng danh tính đã lưu. `logout` giữ lịch sử; `remove` xóa metadata/history đã chọn sau logout. Logout/remove hỏi xác nhận; script chủ động có thể dùng `--yes`.

Không dùng `docker compose run` vì container thứ hai không được sở hữu cùng volume keyring.

<a id="vi-native"></a>
### Chạy Node.js native

Cần **Node.js ≥22.16**, npm, Codex `0.180.0` và credential store đã mở: Keychain (macOS), Credential Manager (Windows), Secret Service + session D-Bus (Linux).

~~~bash
npm ci
npm install --global @openai/codex@0.180.0
npm run build
node dist/cli/index.js doctor
npm run web
~~~

Terminal thứ hai:

~~~bash
node dist/cli/index.js web-token
~~~

Mở http://localhost:8787. CLI native:

~~~bash
node dist/cli/index.js login --alias personal
node dist/cli/index.js status --account personal
node dist/cli/index.js history --account personal
~~~

Không cần `gpt-quota` global. PowerShell dùng `node .\dist\cli\index.js`; dùng `npm.cmd` nếu shim bị chặn. Chưa nghiệm thu native Windows. Nếu đặt `GPT_QUOTA_HOME`, chọn path private **trước login**, dùng chung CLI/web.

<a id="vi-vps"></a>
### VPS: cài source bằng Docker

Website chạy được trên VPS nhưng nguồn mạng phải được OpenAI cho phép. Callback local **không phải** callback OAuth public-domain. Browser OAuth remote cần forwarding riêng.

**VPS mới:**

1. Cài Docker Engine + Compose v2, lấy source vào thư mục app private.
2. Tạo secret gốc theo [bước cài đặt](#vi-install).
3. Dùng **base Compose**, giữ project name:

~~~bash
docker compose -p quota-pilot -f compose.yaml config --quiet
docker compose -p quota-pilot -f compose.yaml build
docker compose -p quota-pilot -f compose.yaml up -d --no-build --wait --wait-timeout 90
docker compose -p quota-pilot -f compose.yaml exec quota gpt-quota web-token
~~~

4. Trên máy cá nhân giữ tunnel chạy:

~~~bash
ssh -N -o ExitOnForwardFailure=yes \
  -L 127.0.0.1:8787:127.0.0.1:8787 user@YOUR_VPS
~~~

Mở **http://localhost:8787**, nhập mã từ **VPS**. Giữ `8787` private.

**Browser OAuth trên VPS qua SSH tunnel:** redirect vẫn phải là callback loopback Codex đã đăng ký (`http://127.0.0.1:1457/auth/callback`). Không đổi thành `http://VPS_IP:1457` và không public port `1457`. Bật override browser từ đúng release rồi restart khi không có login hoặc test đang chạy:

~~~bash
docker compose -p quota-pilot \
  --env-file /path/to/release/deploy.env \
  -f /path/to/release/compose.yaml \
  -f /path/to/release/compose.browser.yaml \
  up -d --no-build --wait --wait-timeout 90
~~~

Với layout chia release trong [`docs/VPS.md`](docs/VPS.md), dùng release hiện tại:

~~~bash
release=$(readlink -f ~/apps/quota-pilot/current)
docker compose -p quota-pilot \
  --env-file "$release/deploy.env" \
  -f "$release/compose.yaml" \
  -f "$release/compose.browser.yaml" \
  up -d --no-build --wait --wait-timeout 90
~~~

Trên máy cá nhân, forward cả web và callback:

~~~bash
ssh -N -o ExitOnForwardFailure=yes \
  -L 127.0.0.1:8787:127.0.0.1:8787 \
  -L 127.0.0.1:1457:127.0.0.1:1457 user@YOUR_VPS
~~~

Giữ terminal này mở, truy cập **http://localhost:8787** rồi chọn **Tiếp tục với OpenAI**. OpenAI gọi callback vào loopback trên máy cá nhân; SSH chuyển request tới Codex trên VPS. Port `1457` trên máy cá nhân phải còn trống và vẫn chỉ bind localhost. Cách này không bypass policy nguồn mạng/khu vực của OpenAI; nếu VPS bị upstream từ chối, dùng nguồn mạng được cho phép hoặc chạy Docker local.

**Tạo `./manage` tùy chọn** cho kiểu source-root đơn giản này:

~~~bash
cat > manage <<'SH'
#!/bin/sh
set -eu
base=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
exec docker compose -p quota-pilot -f "$base/compose.yaml" "$@"
SH
chmod 700 manage
./manage ps
./manage exec quota gpt-quota web-token
~~~

Deployment chia release đang có phải **giữ wrapper gốc**, secret/project/volumes. Không ghi đè bằng wrapper đơn giản này: [runbook VPS/rollback](docs/VPS.md).

CLI device login khi account/workspace/network cho phép:

~~~bash
./manage exec quota gpt-quota login --device-auth --alias server
~~~

VPS từng trả `unsupported_country_region_territory`. Website healthy/đổi UI không giải quyết policy upstream: [xử lý lỗi](docs/LOGIN-TROUBLESHOOTING.md).

**HTTPS:** `compose.https.yaml` và `docker/Caddyfile` chứa domain của instance mẫu. Đổi **cả hai**, cấu hình DNS, mở `80/443`. `GPT_QUOTA_WEB_ORIGIN` phải khớp chính xác HTTPS origin. Xem [HTTPS guide](docs/HTTPS.md); không dùng nguyên domain cũ.

<a id="vi-maintenance"></a>
### Cập nhật, web key và backup

Local dùng `qp`; VPS đơn giản dùng `./manage`; deployment chia release dùng wrapper gốc.

~~~bash
qp ps
qp logs --tail 50 quota
qp exec quota gpt-quota doctor
qp exec quota gpt-quota web-token
~~~

Sau khi nhận/review source mới, chờ hết login/test/tác vụ, backup rồi:

~~~bash
qp build
qp up -d --no-build --wait --wait-timeout 90
~~~

Refresh browser. Đọc migration notes: image cũ có thể không mở database mới.

**Đổi mã truy cập ngay:** thêm `--rotate`, rồi restart để web process nạp mã mới. Các tab cũ phải mở khóa lại.

~~~bash
qp exec quota gpt-quota web-token --rotate
qp restart quota
qp exec quota gpt-quota web-token
~~~

Mã cũng tự rotate khi hết TTL 24 giờ. `web-token` không có `--rotate` chỉ in mã hiện tại.

**Backup:** dừng ghi, bảo vệ named volume và secret gốc ở nơi riêng. HTTPS cần thêm Caddy certificate volumes. Restore đúng secret, profile path/project mapping. [Hướng dẫn backup](docs/DOCKER.md#restart-nâng-cấp-và-backup).

Không xóa volume/tạo lại passphrase/di chuyển profile đã login để chữa lỗi. Quản trị host/Docker vẫn có quyền dữ liệu.

<a id="vi-security"></a>
### Ranh giới bảo mật

| Lớp | Hiện có |
|---|---|
| Web | Key ngẫu nhiên, file `0600`, TTL 24 giờ |
| Browser | Key ở tab memory, localStorage chỉ language/theme |
| HTTP | Host/Origin chính xác, CSP, JSON ≤4 KiB, timeout |
| Chống spam | 120 request/phút theo socket address, `429` và `Retry-After: 60` |
| Tác vụ | 8 active / 64 HTTP task tạm, chặn trùng và khóa profile |
| Credentials | Codex/keyring, SQLite không chứa credential tokens |
| Docker | Non-root, root read-only, drop capabilities, secret mount |

Web key khác OpenAI access/refresh token và passphrase keyring. Codex quản lý refresh OpenAI.

Limiter ở RAM, dùng socket address nên qua proxy có thể chung bucket. Đây là chống bấm lặp/lạm dụng ứng dụng, không phải multi-user auth/WAF/chống DDoS bão hòa mạng. [Chi tiết bảo mật](docs/SECURITY.md).

<a id="vi-help"></a>
### Lỗi thường gặp và giới hạn

| Hiện tượng | Kiểm tra đầu tiên |
|---|---|
| `qp: command not found` | Định nghĩa lại `qp()` ở root |
| Thiếu context `orbstack` | Dùng `qp` generic thay `./manage-local` |
| Unhealthy | Xem `qp logs --tail 50 quota`, secret gốc/path/quyền |
| `401` / `TOKEN_EXPIRED` | Lấy key, restart, mở khóa lại |
| `429` / `BUSY` | Ngừng bấm, chờ; không retry vòng lặp |
| `LOGIN_BUSY` / `LOCKED` | Chờ/kết thúc tác vụ, không xóa live lock |
| `N/A` | Check quota; không cần Test chỉ để điền dữ liệu |
| Consent xong, app báo cần kiểm tra | Xem trạng thái trước reconnect; [browser guide](docs/BROWSER-LOGIN.md) |
| Callback bận | Kiểm listener `1457` của mình, giữ dịch vụ khác |
| Unsupported country/region | Xác minh source access với OpenAI |
| Lịch không chạy | Kiểm Docker/máy thức, timezone, auth, schedule status |

Giới hạn: contract experimental, i18n chưa đầy đủ, native Windows/thiết bị thật chưa nghiệm thu hết, chưa chứng nhận chu kỳ refresh token hoàn chỉnh. Mốc reset không chứng minh quota phục hồi.

<a id="vi-dev"></a>
### Phát triển và đóng góp

~~~bash
npm ci
npm run build
npm run lint
npm run typecheck
npm run test:unit
npm run test:integration
~~~

**Build trước integration**, không ghi `dist` khi test CLI đang đọc. Test thường dùng fixture offline, không OAuth/model traffic thật.

Gate tùy chọn:

~~~bash
npm audit
npm run test:docker
GPT_QUOTA_REAL_CODEX=1 npm run test:integration
~~~

Docker test tạo tài nguyên tạm. Codex opt-in smoke chỉ preflight chưa auth. PowerShell đặt `$env:GPT_QUOTA_REAL_CODEX = '1'`, chạy test rồi bỏ biến.

Chạy gate liên quan, thêm regression test, cập nhật docs khi đổi contract. Không gửi secret, OAuth/callback URL, SSH, database/profile hay backup vào issue/ảnh/commit. Không public `secret-information.md` dù đã ignore.

---

<a id="architecture"></a>
## Architecture / Kiến trúc

~~~mermaid
flowchart LR
    Browser[Web browser] --> Web[Owner web API]
    CLI[CLI] --> Core[AccountService]
    Web --> Core
    Scheduler[Scheduler] --> Core
    Core --> DB[(SQLite metadata and history)]
    Core --> Provider[CodexProvider]
    Provider --> Codex[Codex app-server]
    Codex --> Keyring[OS keyring]
    Codex --> OpenAI[OpenAI]
~~~

~~~mermaid
sequenceDiagram
    participant User as Browser
    participant App as Quota Pilot
    participant Codex as Codex CLI
    participant OpenAI
    User->>App: Add account
    App->>Codex: Start managed login
    Codex-->>User: Fresh authorization link via app
    User->>OpenAI: Sign in and consent
    OpenAI-->>Codex: Loopback callback
    Codex-->>App: Verified identity
    App->>App: Commit account metadata
    App->>Codex: Read quota once
    App-->>User: Account and quota
~~~

SQLite holds metadata, quota, history and schedules; Codex owns credentials and refresh.

SQLite lưu metadata, quota, lịch sử và lịch chạy; Codex quản lý credentials và refresh.

<a id="docs"></a>
## Documentation / Tài liệu

| Guide | Contents / Nội dung |
|---|---|
| [Web](docs/WEB.md) | Interface and actions / Giao diện và thao tác |
| [Docker](docs/DOCKER.md) | Runtime, secret, backup |
| [VPS](docs/VPS.md) | Existing releases and rollback / Deployment hiện có |
| [HTTPS](docs/HTTPS.md) | DNS, Caddy, TLS |
| [Browser OAuth](docs/BROWSER-LOGIN.md) | Callback flow and limits |
| [Login troubleshooting](docs/LOGIN-TROUBLESHOOTING.md) | Verified upstream errors / Lỗi đã xác minh |
| [Security](docs/SECURITY.md) | Trust boundaries / Ranh giới bảo mật |
| [Architecture](docs/ARCHITECTURE.md) | Components and decisions |
| [Specification](docs/SPEC.md) | Requirements / Yêu cầu |
| [Research](specs/001-phase1-mvp/research.md) | Provider sources |

<a id="license"></a>
## License / Giấy phép

Quota Pilot is released under the [MIT License](LICENSE). You may use, modify and redistribute it under the terms in that file.

Quota Pilot được phát hành theo [giấy phép MIT](LICENSE). Bạn có thể sử dụng, chỉnh sửa và phân phối lại theo các điều khoản trong file đó.

Third-party components keep their own licenses and service terms. / Thành phần bên thứ ba giữ giấy phép và điều khoản riêng.
