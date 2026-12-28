# quota.example.com qua HTTPS

Website đích: **https://quota.example.com**. Xem [checklist triển khai và kết quả thực tế](../specs/006-domain-https/tasks.md). Subdomain này dùng chung dữ liệu/mã quản trị với bản VPS trước, không phải instance mới.

Đã xác minh thực tế ngày2026-12-27: DNS authoritative/Cloudflare/Google đúng IP; HTTPS có chứng chỉ Let's Encrypt hợp lệ, HTTP308→HTTPS, assets/API/auth/origin checks pass. Certificate fingerprint giữ nguyên sau khi tạo lại proxy. Chứng chỉ hiện tại hết hạn2027-03-27; Caddy cấu hình tự gia hạn, chưa chờ thử một chu kỳ gia hạn. Nếu máy cá nhân từng tra cứu domain trước khi tạo A record, cache NXDOMAIN có thể còn tồn tại một thời gian; không cần đổi lại bản ghi đang đúng.

## DNS trên Namecheap

Nameserver đã xác minh là dns1/dns2.registrar-servers.com. Trong **Domain List → Manage → Advanced DNS → Host Records**, lưu:

| Type | Host | Value | TTL |
|---|---|---|---|
| A Record | `quota` | `VPS_PUBLIC_IP` | Automatic |

Chỉ sửa bản ghi trùng Host `quota` nếu đã có A/CNAME/URL Redirect; không thay `@`, `www`, nameserver hay email MX/TXT. Không thêm AAAA khi chưa có IPv6 public được cấu hình. `VPS_PRIVATE_IP` là địa chỉ Tailscale dùng SSH, không phải IP để trỏ DNS public. Không dùng URL Redirect thay cho A Record.

Kiểm tra DNS:

```bash
dig +short A quota.example.com @dns1.registrar-servers.com
dig +short A quota.example.com @1.1.1.1
```

Kết quả cần là `VPS_PUBLIC_IP`. Sau khi lưu, authoritative nameserver và cache DNS có thể cập nhật ở các thời điểm khác nhau. Khi chưa phân giải được, Caddy chưa xin được chứng chỉ. Không bỏ kiểm tra chứng chỉ để chữa lỗi; xem log và chờ DNS đúng. Caddy tự thử lại khi issuance thất bại; không restart liên tục để ép ACME.

## Truy cập và vận hành

Sau khi DNS/chứng chỉ đã được xác minh, mở https://quota.example.com và dùng mã quản trị hiện có. Lấy mã trên VPS:

```bash
~/apps/quota-pilot/manage exec quota gpt-quota web-token
~/apps/quota-pilot/manage ps
~/apps/quota-pilot/manage logs --tail 30 caddy
~/apps/quota-pilot/manage exec quota quota-healthcheck
```

HTTP được chuyển hướng sang HTTPS. SSH tunnel localhost8787 vẫn dùng được để quản trị dự phòng. Health của app và trạng thái chạy Caddy không tự chứng minh DNS/chứng chỉ thành công; kiểm tra ngoài VPS bằng `curl --fail --show-error https://quota.example.com/health`. Không đưa mã quản trị vào URL/log/file công khai. Đăng nhập ChatGPT vẫn do bạn tự xác nhận qua device code.

## Cấu hình đã triển khai

`compose.yaml` giữ app non-root/read-only và chỉ publish localhost8787. `compose.https.yaml` thêm Caddy trên network riêng của cùng Compose project, publish TCP80/443. Caddyfile chỉ reverse proxy hostname quota.example.com tới quota8787, giữ Host; `strict_sni_host on` trả421 nếu Host khác TLS SNI. Không thêm access log. Caddy root filesystem/config read-only, drop ALL capabilities và chỉ thêm NET_BIND_SERVICE; không mount Docker socket. `/data` và `/config` của Caddy có volume riêng để giữ ACME/certificate state.

`GPT_QUOTA_WEB_ORIGIN=https://quota.example.com` mở đúng một HTTPS origin. Giá trị phải canonical, không dấu `/` ở cuối, userinfo/path/query/fragment; cấu hình không hợp lệ bị từ chối. App giữ owner Bearer auth, Host/Origin/fetch-metadata guards và giới hạn body/tasks; không tin X-Forwarded-Host/Proto để cấp quyền, không bật wildcard CORS. Chạy base Compose riêng vẫn mặc định localhost-only.

Release hiện tại `20261227T160553Z-8ebf6c8641f4` dùng cùng project quota-pilot, volume quota-pilot_quota-data và secret keyring gốc. Bản này giữ màn hình đăng nhập gọn và sửa phân loại/trạng thái403 theo [điều tra login](LOGIN-TROUBLESHOOTING.md); cấu hình HTTPS của feature006 giữ nguyên. Proxy dùng Caddy2.11.9, image digest pin trong deploy.env; cấu hình tự cấp/gia hạn chứng chỉ theo Caddy. Chưa nghiệm thu một chu kỳ gia hạn thực tế.

## Rollback và backup

`~/apps/quota-pilot/previous` giữ release localhost-only trước đó. Nếu cần rollback về release này, trước tiên stop proxy để ngừng website public, sau đó chạy Compose của release cũ, vẫn cùng project/volume/secret. Kiểm tra health rồi chuyển current về đúng release cũ. Website public sẽ ngừng phục vụ cho tới khi triển khai HTTPS lại; SSH tunnel vẫn dùng được. Chưa thực thi rollback trên dữ liệu thật trong lần này.

Không xóa volume quota-data/caddy-data/caddy-config, không đổi passphrase keyring hay canonical /data. Backup cần bảo vệ cả data/secret gốc và certificate private keys; root/Docker admin vẫn đọc được chúng. Xem [runbook VPS](VPS.md). Public HTTPS không chứng minh nghiệm thu OAuth/quota/model thật, thiết bị mobile thật hay kiểm thử xâm nhập toàn diện.
