# Đăng nhập thiết bị bị403 trên VPS

## Kết quả điều tra ngày2026-12-27

Trên VPS hiện tại, Codex0.180.0 từ chối ở bước `account/login/start` với `type=chatgptDeviceCode`: RPC-32603 chứa `device code request failed with status 403`. Chưa có mã thiết bị hoặc bước xác minh tài khoản. Một request chẩn đoán tới đúng endpoint/code path trong source chính thức trả JSON403 với mã **`unsupported_country_region_territory`**.

Đây là quyết định của máy chủ OpenAI đối với nguồn kết nối của VPS, không phải lỗi cổng80/443, DNS website, mã quản trị Quota Pilot hay bằng chứng tài khoản ChatGPT thiếu quyền. Không có đủ dữ liệu để xác nhận vị trí vật lý VPS hoặc nhận diện địa lý của OpenAI đúng/sai. Không kết luận từ403 chung; nguyên nhân khu vực được xác minh từ JSON upstream trong lần điều tra này.

Theo yêu cầu triển khai local sau đó, bản Docker trên máy cá nhân đã kiểm chứng tạo mã thiết bị thành công bằng Codex thật. Mã chẩn đoán được hủy ngay, không hiển thị/lưu hay xác thực tài khoản. Kết quả này xác nhận bước tạo mã trên môi trường local, không chứng minh VPS đã hết lỗi hoặc tài khoản đã đăng nhập. Xem [vận hành local](../README.md#docker-local-trên-máy-hiện-tại).

Codex app-server bỏ body upstream khi trả lỗi bước tạo mã, chỉ giữ status403. Vì thế ứng dụng phân loại riêng **`DEVICE_AUTH_FORBIDDEN`** khi gặp đúng thông báo đó và giải thích lỗi trước xác minh tài khoản; không tự gán mọi403 là lỗi khu vực. Trang lỗi không còn spinner chạy mãi hay link/mã thiết bị đã bị xóa.

## Cách xử lý đúng nguyên nhân

Liên hệ hỗ trợ OpenAI để xác minh quyền truy cập/nhận diện khu vực của nguồn kết nối này. Cung cấp:

- Sản phẩm: Codex CLI0.180.0, app-server ChatGPT device-code login.
- Môi trường: Ubuntu24.04, Docker, VPS; IPv4 publicVPS_PUBLIC_IP.
- Lỗi: HTTP403, `unsupported_country_region_territory`, ngay bước xin device code, trước xác minh tài khoản.
- Thời điểm tái hiện:2026-12-27 UTC. Không đính kèm mật khẩu, SSH key, token, file auth hay nội dung keyring.

Nhờ nhà cung cấp VPS xác nhận khu vực cấp IP/thông tin geolocation để làm bằng chứng nếu OpenAI nhận diện sai. Chỉ kiểm thử lại khi đã có thay đổi liên quan hoặc hướng dẫn từ hỗ trợ; không lặp yêu cầu login liên tục. Đổi tài khoản/bật device code trong tài khoản không giải quyết được một request vô danh đã bị từ chối vì khu vực ở bước này.

Ứng dụng không tự đổi proxy/IP/endpoint, giả vị trí, tắt TLS, chuyển provider hay sao chép credential để vượt chính sách. Không thể tuyên bố đã sửa đăng nhập thật khi OpenAI vẫn trả lỗi. Theo [checklist](../specs/007-device-login-403/tasks.md), phần thông báo/UI có thể hoàn tất trong khi nghiệm thu đăng nhập thật vẫn **BLOCKED**.

## Nghiệm thu sau khi OpenAI chấp nhận nguồn kết nối

1. Mở website và chủ động chọn đăng nhập lại đúng profile hoặc thêm tài khoản theo nhu cầu; không xóa history/secret để chữa lỗi.
2. Xác nhận mã thiết bị hiển thị, rồi tự hoàn tất đăng nhập trên trang OpenAI. Không gửi mã cho người khác.
3. Nếu OpenAI đã cấp mã nhưng từ chối ở bước tài khoản, kiểm tra quyền Codex và device-code login trong ChatGPT security/workspace permissions theo tài liệu chính thức.
4. Đọc quota riêng khi bạn yêu cầu. Không chạy model test chỉ để kiểm tra việc tạo mã đăng nhập.

Health Docker/website chỉ chứng minh dịch vụ nội bộ sẵn sàng; không chứng minh OpenAI cho phép đăng nhập. Luồng quota/model thật chưa được nghiệm thu trong lần sửa lỗi này.

## Nguồn xác minh

- [OpenAI — Authentication / Login on headless devices](https://developers.openai.com/codex/auth#login-on-headless-devices).
- [Source request/poll device code](https://github.com/openai/codex/blob/1febf8ac6c58811497013493c99c1983bc0ab2e7/codex-rs/login/src/device_code_auth.rs): initial403 là lỗi, khác polling403 đang chờ.
- [Source app-server error wrapper](https://github.com/openai/codex/blob/1febf8ac6c58811497013493c99c1983bc0ab2e7/codex-rs/app-server/src/request_processors/account_processor.rs).
- [Spec/evidence của dự án](../specs/007-device-login-403/spec.md). Chẩn đoán chỉ xuất status/code và cờ phân loại an toàn; không lưu raw HTTP body/login instructions/credentials.
