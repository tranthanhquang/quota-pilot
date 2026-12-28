# Docker trên VPS

Ứng dụng chạy bằng một container Linux giữ keyring, D-Bus và web server. UI chỉ publish trên localhost của host; không có cổng public hay model request nền. CLI vẫn dùng qua `docker compose exec`. Codex và dữ liệu cùng nằm trong container/volume riêng.

Đây là hướng dẫn base Compose. Bản VPS đã thêm domain **quota.example.com** dùng explicit `compose.https.yaml` và Caddy trên80/443 theo [HTTPS runbook](HTTPS.md); app8787 vẫn localhost-only. Vận hành instance đang có bằng `~/apps/quota-pilot/manage`, không tạo lại secret hay một project/volume mới.

## Chuẩn bị

VPS có Docker Engine + Compose plugin, Internet tới registry/npm/Debian/OpenAI và quyền chạy Docker. Dùng thư mục project riêng cho tài khoản triển khai; không mount Docker socket, global ~/.codex hoặc source project của bạn vào container. Xem [security](SECURITY.md).

Trong thư mục project trên VPS, tạo **một lần** mật khẩu mở keyring:

```bash
install -d -m 700 secrets
(umask 077; set -C; openssl rand -hex 32 > secrets/keyring_password)
chmod 444 secrets/keyring_password
```

`set -C` từ chối ghi đè nếu file đã tồn tại; khi đó **dừng và dùng lại file cũ**. Không tạo mật khẩu mới cho volume đang có keyring. File đọc được bởi container UID1000; thư mục cha 0700 chỉ cho tài khoản triển khai truy cập. Không đặt `secrets/` trong thư mục chia sẻ. Compose secrets ở chế độ local là bind mount read-only, **không phải** dịch vụ mã hóa secret trên host. Chủ Docker daemon/root vẫn có thể đọc secret và dữ liệu.

Secret nằm trong `.gitignore` và ngoài Docker build context theo allowlist `.dockerignore`; không truyền qua env/build arg/image. Có thể đặt file ở private directory khác và chọn path bằng `GPT_QUOTA_KEYRING_PASSWORD_FILE`. Không ghi nội dung secret vào `.env`, terminal log hoặc Git.

## Build và khởi động

```bash
docker compose build
docker compose up -d --wait
docker compose ps
docker compose exec quota gpt-quota doctor
```

Image có Node 24, Codex CLI 0.180.0 và chỉ npm production dependencies. Runtime user `node` UID1000, filesystem gốc read-only, `/tmp` tmpfs, không capabilities/public port; web publish `127.0.0.1:8787:8787`. Một volume `quota-data` chứa SQLite/profiles, web access key và keyring mã hóa tại `/data`. Không cần Node hay Codex trên VPS host.

`doctor` có thể báo WARN OS keyring chưa kiểm chứng login thật; healthcheck container kiểm Secret Service và HTTP /health cục bộ, không gọi OpenAI. `healthy` không có nghĩa tài khoản ChatGPT đã đăng nhập hoặc còn quota.

## Mở giao diện web

```bash
docker compose exec quota gpt-quota web-token
```

Mở http://localhost:8787 và nhập mã vừa lấy. Nếu chạy trên VPS, mở tunnel từ máy cá nhân: `ssh -N -L 8787:127.0.0.1:8787 user@VPS_IP`, rồi truy cập cùng URL localhost. Xem [hướng dẫn UI](WEB.md). Không dùng secret mở keyring làm mã truy cập web và không mở port 8787 public.

## Đăng nhập từ máy cá nhân

```bash
docker compose exec quota gpt-quota login --device-auth --alias personal
```

CLI hiển thị URL xác minh của OpenAI và mã thiết bị. Mở URL bằng trình duyệt trên máy cá nhân, đăng nhập đúng tài khoản và nhập mã. Container chờ kết quả từ Codex, không cần mở trình duyệt/callback trên VPS. Không chia sẻ mã/URL, không dùng mã từ người khác. Tài khoản/workspace phải cho phép device-code login trong security/admin settings; nếu policy không cho phép thì thao tác thất bại, không tự fallback.

Các lệnh tiếp theo:

```bash
docker compose exec quota gpt-quota accounts
docker compose exec quota gpt-quota status --account personal
docker compose exec quota gpt-quota history --account personal
# Chỉ chạy khi bạn chủ động muốn gửi request tiêu thụ quota:
docker compose exec quota gpt-quota test --account personal
# Đăng nhập lại đúng profile/danh tính:
docker compose exec quota gpt-quota login --device-auth --account personal
# Có xác nhận; history được giữ mặc định:
docker compose exec quota gpt-quota logout --account personal
```

Không dùng `docker compose run` cho tác vụ hàng ngày: nó tạo daemon thứ hai và bị volume lock từ chối. Dùng `exec` để chia sẻ Secret Service của container đang chạy. Cùng volume chỉ chạy một container; CLI vẫn có lock riêng từng account.

## Restart, nâng cấp và backup

```bash
docker compose stop
docker compose up -d --wait
# Sau khi cập nhật code:
docker compose build
docker compose up -d --wait
```

`docker compose down` giữ volume; `down --volumes` xóa dữ liệu nên **không dùng trên dữ liệu thật**. Giữ Compose project name ổn định (thư mục project hoặc `-p`) để dùng đúng volume. Không thay đường dẫn `/data`/profile sau login vì namespace keyring của Codex phụ thuộc canonical path.

Trước backup, dừng container để SQLite và keyring không bị ghi đồng thời; backup volume bằng công cụ Docker/nhà cung cấp và lưu nguyên secret ở nơi bảo mật riêng. Không đưa backup vào Git/public storage. Restore cả volume và **đúng secret cũ**, giữ owner UID1000/path/project mapping. Mất secret/volume có thể cần đăng nhập lại và không khôi phục được history; không hứa phục hồi credentials khi mất passphrase.

Sai/mất quyền đọc secret: container không lên healthy, không ghi đè keyring. Kiểm tra path/permissions và bản secret gốc, không reset DB/keyring để chữa lỗi. Nếu volume lock đang bận, kiểm tra container cũ trước; lock này dùng flock kernel nên được giải phóng khi process chết. Account operation lock sau SIGKILL vẫn theo hướng dẫn [SECURITY](SECURITY.md).

## Kiểm thử và giới hạn

```bash
npm run test:docker
```

Script dùng project/image/volume/secret tạm riêng, build image, assert non-root/read-only/loopback-only port, web API từ chối thiếu access key, keyring mã hóa, metadata/secret tồn tại qua recreation, sai/missing unlock secret bị từ chối, singleton và Codex Linux unauthenticated preflight. Cleanup chỉ tài nguyên test-owned. Không đăng nhập hay gửi inference. Chạy Docker tests cần Docker daemon; npm chỉ dùng để gọi script Node, không cần install dependency trước.

Tình trạng thực thi cuối cùng ghi trong [handoff](../.agent/handoff.md). Build/container test trên máy local không chứng minh đã triển khai lên VPS hoặc đã login được tài khoản thật. Code login qua device-code cần nghiệm thu tương tác riêng. Image build theo kiến trúc host; amd64/arm64 chỉ được đánh dấu đã kiểm chứng khi có build/runtime tương ứng.

### Kết quả đã chạy (2026-12-27)

Image và assertion suite đã pass trên Linux ARM64 qua Docker local, gồm web/auth/keyring/recreation và Codex unauthenticated preflight. Image/cache local trước đó đã được xóa theo yêu cầu của bạn; lần deploy không build Docker trên máy local.

Sau khi người dùng cung cấp SSH và ủy quyền deploy, bản Linux amd64 đã build/chạy thật trên VPS Ubuntu24.04: container healthy, HTTP401/200/403, assets đúng source, Codex0.180.0 unauthenticated preflight và SQLite integrity pass; tạo lại container giữ owner access key, SQLite file và encrypted keyring probe. Probe được xóa, không để tài khoản mẫu. WireGuard giữ nguyên ID/thời điểm khởi động/restart count/healthy. Website chỉ bind localhost8787. Xem [runbook bản VPS](VPS.md) và [evidence](../specs/005-vps-deploy/tasks.md). Chưa login ChatGPT hoặc gửi model request; healthy không thay cho nghiệm thu tài khoản thật.
