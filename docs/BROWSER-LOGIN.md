# Browser OAuth trên Docker local

Luồng hiện tại: Quota Pilot gọi `account/login/start` với `type=chatgpt`, nhận `authUrl` mới do Codex tạo, hiển thị link trong tác vụ chỉ chủ ứng dụng đọc được. Người dùng đăng nhập trên OpenAI, callback mang authorization code về Codex. Codex xác minh state/PKCE, đổi code, lưu/refresh credentials trong keyring; ứng dụng chỉ đọc trạng thái/identity. Không lấy token từ session browser, không tự dùng lại URL đã dán trong chat.

## Sử dụng

```bash
cd <repo-path>
./manage-local ps
./manage-local exec quota gpt-quota web-token
```

Mở http://localhost:8787, nhập mã quản trị cũ, thêm/đăng nhập lại tài khoản rồi bấm link OpenAI. Hoàn tất trên cùng máy đang chạy Docker; callback là `http://127.0.0.1:1457/auth/callback`. Sau trang kết quả Codex, quay lại Quota Pilot. Không cần bật device-code login cho phương thức browser này. Quyền tài khoản/workspace và chính sách truy cập OpenAI vẫn áp dụng; không hứa bypass blocker khu vực của VPS.

Trên VPS, giữ callback loopback và forward bằng SSH; không đổi redirect thành IP public:

```bash
ssh -N -o ExitOnForwardFailure=yes \
  -L 127.0.0.1:8787:127.0.0.1:8787 \
  -L 127.0.0.1:1457:127.0.0.1:1457 user@YOUR_VPS
```

Bật `compose.browser.yaml` cùng release trước khi mở login. Port `1457` không được public. Forwarding chỉ đưa callback tới Codex; không xử lý hoặc lấy token.

Ứng dụng chờ tối đa3 phút và chỉ một browser login cùng lúc. Đóng dialog không hủy yêu cầu; chờ kết thúc/hết hạn trước khi tạo phiên khác. Không chia sẻ authUrl hoặc callback URL. Mã quản trị web vẫn là mã local cũ, không phải token OpenAI.

## Docker callback và cổng1455

Host1455 đã thuộc CLIProxyAPI, không đổi cấu hình/dừng dịch vụ đó. Codex0.180.0 có cổng callback dự phòng **1457 đã được đăng ký** trong source chính thức. Khi bật `compose.browser.yaml`:

1. Quota Pilot reserve container-only127.0.0.1:1455 bằng responder409 không hủy tiến trình nào.
2. Codex phát hiện1455 bận và tự chọn loopback1457, tạo redirect URI đúng1457. Không sửa/chế lại authUrl.
3. Docker chỉ publish host127.0.0.1:1457 tới HTTP bridge1456 trong container; bridge chuyển GET `/auth/callback` và `/success` tới cố định127.0.0.1:1457.

Bridge không xử lý token, không ghi query/access log, không forward Cookie/Authorization, từ chối Host/path/method khác, giới hạn request và ép no-store/no-referrer. `/cancel` không được forward. Codex chịu trách nhiệm xác minh state và token exchange. HTTP503 khi chưa có login chờ là bình thường, không phải healthcheck failure.

`manage-local` dùng đúng context/project/base+override, không public1456/1457 ra LAN. Base Compose và VPS không tự bật bridge; bản mới chưa được deploy lên VPS. Native `npm run web` không dùng bridge, Codex tự bind callback theo cơ chế native; tránh chạy login đồng thời với các ứng dụng khác. Đây không phải callback HTTPS tùy ý về domain.

## Code mã thiết bị được giữ lại

Theo yêu cầu, web dispatch cũ trong `src/web/server.ts`, render/copy trong `web/app.js` và phần nhập mã trong `web/index.html` được giữ dưới dạng comment, không chạy. Core/provider và CLI `--device-auth` vẫn hoạt động và còn test riêng. Khi muốn bật lại web device flow cần khôi phục đồng bộ dispatch, markup, render và `navigator` global của copy handler; không chỉ bật một dòng. Hiện không có dropdown tự fallback.

## Bằng chứng và giới hạn

[Checklist](../specs/008-browser-login/tasks.md) ghi kết quả build/typecheck/lint và122 test liên quan. Runtime local đã xác minh Codex tạo hai link mới với1457/S256/state+challenge khác nhau, wrong-state400 không kết thúc login, provider-error callback kết thúc thất bại và identity vẫn AUTH. Codex trả HTTP200 cho trang báo lỗi OAuth nhưng gửi kết quả failure; không xem HTTP200 của trang callback là đã đăng nhập.

Người dùng đã xác nhận browser login thành công trên giao diện mới; dữ liệu thực tế có1 tài khoản authenticated cùng lịch sử quota/kiểm thử mới do người dùng thao tác. Agent không thực hiện consent hay gửi model request, không đọc token. Chưa chờ một chu kỳ refresh token, chưa kiểm chứng callback từ thiết bị khác hoặc public VPS. Giữ volume/secret gốc; old image `gpt-quota-manager:before-browser-login` được giữ để rollback có chủ đích. [Nguồn callback/fallback](https://github.com/openai/codex/blob/1febf8ac6c58811497013493c99c1983bc0ab2e7/codex-rs/login/src/server.rs), [hướng dẫn remote chính thức](https://learn.chatgpt.com/docs/auth#fallback-forward-the-localhost-callback-over-ssh).

## Hoàn tất đăng nhập và quota ban đầu

Sau khi Codex xác nhận identity, ứng dụng lưu trạng thái và UUID của lần đăng nhập cùng transaction SQLite. Polling của phiên mới có thể khôi phục kết quả đã commit dù server mất RAM; không đoán thành công từ alias/tài khoản cũ. Không lưu authUrl/state/code/token. Phiên lịch sử trước bản sửa thiếu UUID không thể khôi phục theo cách này. Khởi động lại trước khi commit vẫn có thể làm gián đoạn OAuth; không cập nhật Docker khi đang đăng nhập.

UI đóng popup sau xác thực rồi đọc quota đúng một lần, không gửi model request. Lỗi đọc quota/danh sách được báo riêng, không ghi đè kết quả đăng nhập. Nếu nguồn thiếu quota thì vẫn `N/A`; bấm **Kiểm tra quota**, không cần **Kiểm thử**. Nếu khóa/tải lại tab giữa luồng, bước đọc quota có thể không chạy; dùng nút thủ công sau khi mở lại.

[Feature009](../specs/009-login-completion/tasks.md) ghi regression test và bằng chứng triển khai. Sau cập nhật local, tải lại trang để nhận JavaScript mới; tài khoản cũ không cần đăng nhập lại.
