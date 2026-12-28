# Giao diện web Quota Pilot

HTML/CSS/JavaScript thuần, tiếng Việt, dùng chung SQLite và luồng Codex với CLI. Mở trang chỉ đọc dữ liệu đã lưu. Đăng nhập và request kiểm thử cần thao tác của bạn. Sau đăng nhập thành công, UI tự đọc quota đúng tài khoản một lần; mở trang/tải lại danh sách vẫn chỉ đọc cache.

Theo yêu cầu mới, UI source local hiện dùng **browser authorize link**; code web mã thiết bị được giữ/comment, CLI --device-auth giữ nguyên. Dùng `./manage-local` để có callback loopback1457 trong Docker, xem [browser login](BROWSER-LOGIN.md). Bản VPS đang chạy vẫn là bản device flow trước đó; thay source không tự triển khai VPS hay giải quyết nguồn truy cập bị OpenAI từ chối.

## Chạy trên máy local

```bash
npm ci
npm run build
npm run web
```

Giữ terminal server đang chạy. Mở terminal khác trong thư mục project để lấy mã quản trị:

```bash
node dist/cli/index.js web-token
```

Mở **http://localhost:8787**, dán mã truy cập rồi chọn **Mở không gian**. Mã này là quyền quản trị ứng dụng, khác với mật khẩu ChatGPT và secret mở keyring; không chia sẻ hay đưa vào URL. Mã nằm trong `web-access-token` ở data root riêng tư, không nằm trong SQLite. CLI và web phải dùng cùng `GPT_QUOTA_HOME` nếu bạn đã đặt override.

Web local mặc định bind `127.0.0.1:8787`. `GPT_QUOTA_WEB_PORT` đổi port khi chạy trực tiếp; địa chỉ browser phải dùng đúng port đó. `GPT_QUOTA_WEB_HOST=0.0.0.0` chỉ dành cho interface bên trong container đã có loopback publication, không dùng để mở public server. Không có tài khoản mẫu hay quota giả trong ứng dụng thật.

Public domain dùng `GPT_QUOTA_WEB_ORIGIN` với đúng canonical HTTPS origin và proxy TLS được cấu hình riêng. Xem [quota.example.com qua Caddy Docker](HTTPS.md). Tùy chọn này giữ xác thực và kiểm tra Host/Origin; không dùng Forwarded headers để mở wildcard. Nếu không đặt origin thì hành vi localhost-only giữ nguyên.

## Chạy bằng Docker/VPS

Bản đã deploy trên VPS dùng lệnh `~/apps/quota-pilot/manage`; xem [runbook truy cập/vận hành](VPS.md). Các bước dưới dành cho tự dựng một instance mới, không tạo lại secret cho bản đang chạy.

Chuẩn bị Docker secret một lần theo [Docker guide](DOCKER.md), giữ nguyên secret nếu volume đã tồn tại. Sau đó:

```bash
docker compose build
docker compose up -d --wait
docker compose exec quota gpt-quota web-token
```

Compose chỉ publish `127.0.0.1:8787:8787`. Nếu container chạy trên cùng máy, mở http://localhost:8787. Nếu chạy VPS, trên máy cá nhân mở SSH tunnel (thay user/IP bằng thông tin máy của bạn):

```bash
ssh -N -L 8787:127.0.0.1:8787 user@VPS_IP
```

Giữ SSH tunnel đang chạy và mở http://localhost:8787 trên máy cá nhân. Không cần mở firewall public cho 8787. Base Compose giới hạn Host/Origin cho localhost với đúng port; bản domain riêng thêm exact HTTPS origin và Caddy trên80/443 theo [HTTPS guide](HTTPS.md). Không bỏ xác thực hoặc đổi8787 thành public để chữa lỗi truy cập.

## Thao tác trên giao diện

- **Thêm tài khoản:** đặt alias, chọn Tiếp tục với OpenAI rồi mở link browser mới (bản local). Sau xác thực, popup đóng và UI tự đọc quota một lần, không gửi model request. Bản VPS cũ vẫn dùng mã thiết bị. Chỉ nhập mật khẩu trên trang chính thức OpenAI, không nhập vào Quota Pilot.
- **Kiểm tra quota:** nút trên từng thẻ chỉ gọi đúng tài khoản đó. `N/A` nghĩa là chưa có dữ liệu/nguồn không hỗ trợ. Scheduler trong VPS tự đọc quota của các tài khoản đã xác thực mỗi 60 giây, kể cả khi không mở trình duyệt; Store observer phát sự kiện SSE cho các tab đã đăng ký, rồi browser đọc lại kết quả đã lưu trong SQLite. Nếu một account vừa được kiểm tra thủ công, scheduler bỏ qua account đó cho tới khi đủ 60 giây từ `lastChecked`, tránh gọi trùng. Đây là thao tác đọc quota, không gửi model request và không tiêu thụ token. Nút Tải lại danh sách chỉ đọc cache trong SQLite, không tự gọi lại quota.
- **Kiểm thử:** có hộp xác nhận tiêu thụ quota; sau request, hiển thị mức dùng trước/sau, chênh lệch và thay đổi mốc reset. Không cam kết 1% usage hoặc bắt đầu chu kỳ mới. Lỗi sau-read hiện kết quả chưa đủ dữ liệu.
- **Dấu ⋯:** đổi alias, đăng nhập lại, xem lịch sử, đăng xuất hoặc xóa tài khoản. Relogin kiểm tra cùng danh tính. Logout giữ history; xóa có xác nhận và loại bỏ history của tài khoản được chọn.
- **Khóa giao diện:** nút thoát ở thanh bên xóa mã truy cập khỏi bộ nhớ tab. Tải lại/đóng tab cũng khóa. Tác vụ đã được bạn xác nhận vẫn có thể hoàn tất/hết hạn ở server, không bị hủy chỉ vì đóng dialog/tab. Không tự động thử lại model request.

Nếu lần tự động đọc quota thất bại, card tài khoản hiển thị alert màu đỏ pastel dưới dòng cập nhật lần cuối; lần đọc thành công tiếp theo sẽ xóa alert. Thanh quota dùng xanh (còn 81–100%), vàng (còn 15–80%) và đỏ pastel (còn 0–14%); track đỏ vẫn hiển thị khi quota đã hết.

Mã quản trị chỉ được giữ trong bộ nhớ JavaScript, không cookie/localStorage/sessionStorage. Mã thiết bị chỉ có trong tác vụ tạm đang đăng nhập, không ghi DB/history/log và được xóa khỏi kết quả khi tác vụ kết thúc. Backend giới hạn 8 tác vụ đang chạy và 64 bản ghi tạm; bản ghi hoàn tất cũ được loại sau 5 phút khi nhận tác vụ mới. Polling chỉ đọc trạng thái local, không gửi thêm request Codex. Login mới lưu UUID của đúng lần đăng nhập trong history cùng transaction xác thực; khi tiến độ RAM mất, backend chỉ phục hồi kết quả đã commit có UUID trùng khớp và tài khoản còn authenticated. Tác vụ chưa commit hoặc lịch sử cũ thiếu UUID trả `TASK_NOT_FOUND`; UI báo chưa xác nhận kết quả, không suy đoán từ tài khoản đã có. Lỗi tải danh sách/quota sau xác thực chỉ hiện cảnh báo “Đăng nhập đã hoàn tất…”, không đổi thành đăng nhập thất bại. Không retry/model fallback; khi nguồn không cung cấp cửa sổ quota, giữ `N/A` và cho phép Kiểm tra quota thủ công.

## Kiểm thử và giới hạn thực tế

`npm run test:unit` gồm test DOM với happy-dom (dev-only), xác thực khóa, lọc/tìm, N/A, text injection, device code, xác nhận test, history và khóa trang. Đây là môi trường DOM giả lập, không chứng nhận pixel/layout trên browser thật. `npm run test:integration` kiểm HTTP/auth/Host/Origin/body/task queue và core/SQLite. `npm run test:docker` kiểm container web + keyring + private loopback + real Linux Codex unauthenticated preflight, không login/inference.

Chrome/Edge điều khiển trực tiếp không được cấp quyền. Sau đó đã dùng Chromium headless riêng; [ảnh desktop/mobile thực tế](screenshots/README.md) đã chụp và xem ở viewport1440/390px, không tràn ngang hoặc lỗi JavaScript. Chưa nghiệm thu thiết bị mobile vật lý. Dữ liệu ảnh là mẫu, không có OAuth thật hoặc VPS bên ngoài. Xem [task state](../specs/003-web-ui/tasks.md) cho kết quả thực tế và phần còn lại.

## Bố cục dành riêng cho điện thoại

Bản mobile mới dùng toàn bộ chiều ngang, bỏ sidebar thu nhỏ. Trên cùng là app bar và nút Khóa; dưới cùng là Tài khoản / Thêm tài khoản / Hướng dẫn. Thống kê tổng tài khoản chiếm ô lớn, hai chỉ số còn lại xếp bên cạnh. Ô tìm kiếm đặt trước bộ lọc; quota5giờ và tuần thành hai panel cạnh nhau. Thanh quota biểu thị phần còn lại:100% xanh đầy,99% chừa1% nền; dòng phụ vẫn hiển thị phần đã dùng. Nút Kiểm tra quota chiếm trọn hàng, Kiểm thử/Lịch sử ở hàng tiếp theo, vùng chạm chính ít nhất44px. Hộp thoại mở thành bottom sheet sát đáy, input16px và safe-area padding.

Áp dụng khi rộng<=700px và điện thoại cảm ứng xoay ngang rộng<=950px/cao<=500px. Desktop đã duyệt giữ nguyên bố cục, xác minh ảnh1440px bằng nhau hoàn toàn với phiên bản trước khi dùng cùng dữ liệu. Ảnh [mobile tổng quan](screenshots/04-mobile.png), [thẻ tài khoản](screenshots/09-mobile-account.png) và [kết nối](screenshots/07-mobile-connect.png). Test render headless không thay thế nghiệm thu Safari/thiết bị vật lý.

## Lịch kiểm thử tự động

Trong menu `⋯` của từng tài khoản, chọn **Đặt lịch kiểm thử**. Chọn ngày, giờ và múi giờ; mặc định là `Asia/Ho_Chi_Minh (UTC+7)` và chọn **Chạy một lần** (mặc định) hoặc **Lặp hằng ngày**. Lịch luôn gắn với đúng tài khoản được chọn và gọi cùng thao tác **Kiểm thử** hiện tại: gửi một request thật, đọc quota trước/sau và lưu lịch sử. Đây là thao tác có thể tiêu thụ quota.

Lịch được lưu trong SQLite, tự chạy khi web container đang hoạt động, không chạy bù hàng loạt sau khi máy tắt, và tự dừng nếu tài khoản hết xác thực. Lịch một lần tắt sau khi chạy; lịch hằng ngày chuyển sang ngày kế tiếp. Có thể xóa lịch trong cùng hộp thoại. Không có cron expression, prompt tùy ý, retry hay fallback tài khoản.

Danh sách múi giờ gồm `Asia/Ho_Chi_Minh (UTC+7)`, UTC, Tokyo, Singapore, Kolkata, London, Berlin, New York và Los Angeles. Mỗi lịch lưu múi giờ riêng; lịch cũ được nâng cấp với mặc định `Asia/Ho_Chi_Minh`.

Ba thẻ kiểu lặp chỉ cho phép chọn một lựa chọn: **Chạy một lần**, **Lặp hằng ngày** hoặc **Lặp hằng tuần**. Khi chọn hằng tuần, ngày đã chọn được suy ra thành thứ và ô ngày chuyển thành ô chọn thứ; giờ vẫn giữ nguyên. Lịch tuần chạy lại đúng thứ đó mỗi tuần.

## Mã truy cập và giới hạn an toàn

Mã access web mặc định có TTL **24 giờ** tính từ lần tạo/rotate. Hết hạn, API trả `TOKEN_EXPIRED`; lấy mã mới bằng `gpt-quota web-token` rồi khởi động lại web container để nạp mã mới. Mã nằm trong file private `web-access-token` quyền0600, không nằm trong SQLite/browser storage.

API giới hạn tối đa120 request/phút cho mỗi client, body JSON tối đa4KiB, timeout HTTP10 giây, tối đa8 task chạy và64 task lưu tạm. Cùng một thao tác trên cùng tài khoản bị từ chối khi task trước còn chạy. Frontend khóa nút lưu lịch trong lúc submit; backend vẫn là lớp bảo vệ chính. Đây là bảo vệ ứng dụng chống lặp request/quá tải thông thường, không thay thế firewall/WAF hoặc chống DDoS volumetric ở hạ tầng mạng.


### Đổi mã access ngay

`web-token` không có tùy chọn chỉ in mã hiện tại. Muốn đổi ngay, rotate rồi restart web để process nạp mã mới:

```bash
# Docker local
./manage-local exec quota gpt-quota web-token --rotate
./manage-local restart quota
./manage-local exec quota gpt-quota web-token

# VPS release hiện có
~/apps/quota-pilot/manage exec quota gpt-quota web-token --rotate
~/apps/quota-pilot/manage restart quota
~/apps/quota-pilot/manage exec quota gpt-quota web-token
```

Mã cũ sẽ bị từ chối sau khi process mới khởi động. Giữ volume và secret keyring; không xóa file thủ công.
