# Bản Docker trên VPS

Runbook cho bản triển khai được người dùng ủy quyền ngày 2026-12-27. Thông tin SSH nằm trong file riêng người dùng cung cấp, không nằm trong image, source release hoặc tài liệu này. Xem kết quả nghiệm thu tại [checklist](../specs/005-vps-deploy/tasks.md).

Theo yêu cầu bổ sung, bản hiện tại thêm **quota.example.com** với Caddy Docker. Xem [DNS/HTTPS](HTTPS.md) và [trạng thái chứng chỉ](../specs/006-domain-https/tasks.md). Hướng dẫn SSH tunnel dưới đây vẫn hoạt động cho quản trị dự phòng.

## Mở website từ máy cá nhân

Dùng đúng identity/target/options SSH trong `secret-information.md`, thêm `-N -o ExitOnForwardFailure=yes -L 127.0.0.1:8787:127.0.0.1:8787`. Ví dụ với placeholder cần thay bằng thông tin của bạn:

```bash
ssh -i <SSH_KEY_PATH> -o IdentitiesOnly=yes -o ExitOnForwardFailure=yes -N -L 127.0.0.1:8787:127.0.0.1:8787 <USER>@<VPS_HOST>
```

Giữ terminal này mở. Trong terminal SSH khác, lấy mã quản trị trên VPS:

```bash
~/apps/quota-pilot/manage exec quota gpt-quota web-token
```

Mở **http://localhost:8787** trên máy cá nhân, nhập mã quản trị rồi thêm tài khoản bằng device-code login. Bạn tự xác nhận bằng tài khoản ChatGPT trong trình duyệt. Không dùng mật khẩu SSH/keyring làm mã quản trị web. Nếu cổng local8787 đang bận, dừng listener của chính bạn hoặc chọn máy cá nhân khác; app hiện kiểm tra Host/cổng8787 nên không tự đổi cổng tunnel.

## Vận hành trên VPS

```bash
~/apps/quota-pilot/manage ps
~/apps/quota-pilot/manage logs --tail 50 quota
~/apps/quota-pilot/manage exec quota gpt-quota doctor
~/apps/quota-pilot/manage exec quota gpt-quota accounts
~/apps/quota-pilot/manage restart quota
~/apps/quota-pilot/manage exec quota quota-healthcheck
```

`manage` chọn đúng Compose project `quota-pilot`, release hiện tại, image và đường dẫn secret dù chạy từ thư mục khác. Khởi động lại có thể mất khoảng30 giây trước healthcheck kế tiếp. `restart: unless-stopped` cho phép Docker tự khởi động sau khi daemon/host khởi động, trừ khi bạn chủ động stop; chưa reboot VPS để nghiệm thu.

Ứng dụng chỉ publish `127.0.0.1:8787`, không mở bằng `http://VPS_IP:8787`. Caddy riêng publish80/443 cho domain HTTPS. `healthy` của app xác nhận HTTP và Secret Service, không xác nhận đã đăng nhập ChatGPT/còn quota hay cấp được certificate. Các WARN của doctor về login thật/managed hooks vẫn cần nghiệm thu riêng.

## Dữ liệu và bản phát hành

| Thành phần | Vị trí |
|---|---|
| Thư mục riêng | `~/apps/quota-pilot`, mode0700 |
| Bản đang chạy | `current` → `releases/20261227T160553Z-8ebf6c8641f4` |
| Bản trước | `previous` → `releases/20261227T145854Z-957c0b3df362` |
| Mã nguồn và manifest | `releases/<release>/source-manifest.sha256` |
| App image | `gpt-quota-manager:vps-20261227T160553Z-8ebf6c8641f4` |
| Proxy image | Caddy2.11.9, pinned repo digest trong deploy.env |
| Cấu hình release | `releases/<release>/deploy.env`, chỉ image/path, không chứa mật khẩu |
| Mật khẩu mở keyring gốc | `shared/secrets/keyring_password`, thư mục cha0700, file444 để container UID1000 đọc |
| SQLite/profiles/web access key/keyring | Docker volume `quota-pilot_quota-data` → `/data` |

Giữ **cả volume và đúng mật khẩu mở keyring gốc**. Xem [backup/restore](DOCKER.md#restart-nâng-cấp-và-backup). Không tạo lại secret, không chạy `down --volumes`, không thay Compose project name hay canonical `/data`. Chủ VPS/root/Docker vẫn có thể đọc dữ liệu; backup phải lưu riêng, bảo mật.

## Nâng cấp và rollback

Nâng cấp bằng release mới: chạy các gate phù hợp, đóng gói allowlist source/build files, đối chiếu SHA256 sau upload và giải nén archive tin cậy bằng `tar --extract --gzip --same-permissions`. Khi dùng umask077, thiếu `--same-permissions` làm package.json0600 và container non-root không khởi động. Kiểm tra package.json0644 trước build. Không đưa file SSH, secrets, node_modules hay dữ liệu người dùng vào archive/build context.

Mỗi release có image tag riêng và `deploy.env` trỏ về **cùng secret cũ**. Dùng `docker compose -p quota-pilot --env-file <release>/deploy.env -f <release>/compose.yaml build`, sau đó `up -d --no-build --wait --wait-timeout 90`. Chỉ chuyển `current` sau health/auth/assets và persistence checks; giữ release/image cũ cho rollback. Source SHA hiện tại nằm trong checklist/handoff; runtime image ID nằm trong file `deployed-image-id` của release.

Rollback chỉ khi đã có release cũ tương thích schema và image còn tồn tại. Kiểm tra tên, đặt `old_release` bằng đúng basename đã xác minh; các lệnh sau thay container hiện tại nhưng giữ volume/secret:

```bash
cd ~/apps/quota-pilot
old_release=<VERIFIED_PREVIOUS_RELEASE>
test -f "releases/$old_release/deploy.env"
./manage stop caddy
docker compose -p quota-pilot --env-file "releases/$old_release/deploy.env" -f "releases/$old_release/compose.yaml" up -d --no-build --wait --wait-timeout 90
ln -s "releases/$old_release" current.next
mv -Tf current.next current
./manage ps
```

Release previous hiện là bản localhost-only trước khi thêm HTTPS; ví dụ rollback trên ngừng proxy/public website và giữ quyền quản trị qua SSH tunnel. Chưa chạy thử rollback trên dữ liệu thật. Nếu rollback tới release có compose.https.yaml thì phải thêm đúng override đó trước khi up. Các phiên bản có migration cần kế hoạch/backup riêng; rollback image không tự rollback DB. Không prune tài nguyên Docker chung hay tác động container WireGuard.

## Giới hạn nghiệm thu

Deploy kiểm tra môi trường/container/HTTP/keyring và Codex chưa đăng nhập; không thực hiện ChatGPT OAuth, đọc quota thật hoặc gửi model request. Không tự chạy scheduler hay tiêu thụ1%: các chức năng này chưa triển khai. Nghiệm thu live account cần thao tác chủ động của chủ tài khoản theo [hướng dẫn UI](WEB.md).

Điều tra403 sau deploy xác minh request tạo mã thiết bị từ VPS bị OpenAI trả `unsupported_country_region_territory`, trước xác minh tài khoản. App đã sửa phân loại lỗi/trạng thái UI nhưng đăng nhập thật vẫn BLOCKED; xem [chẩn đoán và xử lý](LOGIN-TROUBLESHOOTING.md). Không xem container healthy như bằng chứng OpenAI đã chấp nhận nguồn kết nối.
