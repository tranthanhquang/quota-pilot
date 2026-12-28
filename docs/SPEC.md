# GPT Quota Manager — Technical Specification

## 1. Mục tiêu

Xây dựng công cụ quản lý và kiểm tra quota Codex của từng tài khoản ChatGPT.

Hệ thống cho phép người dùng:

- Đăng nhập tài khoản ChatGPT.
- Quản lý nhiều tài khoản độc lập.
- Kiểm tra quota 5 giờ và quota tuần.
- Xem thời điểm quota được khôi phục.
- Gửi request kiểm thử thủ công bằng tài khoản được chỉ định.
- Đối chiếu quota trước và sau request để xác minh cơ chế bắt đầu chu kỳ sử dụng.

Hệ thống không có chức năng reset quota trực tiếp hoặc vượt giới hạn sử dụng của nhà cung cấp.

## 2. Technology Stack

| Thành phần | Công nghệ |
|---|---|
| Runtime | Node.js 22+ |
| Language | TypeScript |
| CLI | Commander.js |
| Database | SQLite |
| Authentication | Codex OAuth thông qua cơ chế được hỗ trợ |
| Validation | Zod |
| Logging | Pino |
| Testing | Vitest |
| Package Manager | npm |
| Platform | Windows, macOS, Linux |

Không yêu cầu Docker hoặc VPS.

## 3. Functional Requirements

### FR-01: Authentication

- Đăng nhập bằng tài khoản ChatGPT.
- Hỗ trợ xác thực thông qua trình duyệt.
- Quản lý phiên xác thực riêng biệt cho từng tài khoản.
- Không yêu cầu người dùng nhập mật khẩu ChatGPT vào tool.
- Sử dụng cơ chế lưu trữ thông tin xác thực an toàn.
- Hỗ trợ đăng nhập lại khi phiên hết hạn.

### FR-02: Account Management

Quản lý các thông tin:

- Account ID.
- Email.
- Alias.
- Subscription plan.
- Authentication status.
- Last login.
- Last checked.
- Last successful request.

Cho phép thêm, xóa, đổi alias và lựa chọn tài khoản.

### FR-03: Quota Monitoring

Hiển thị các thông tin nếu nguồn dữ liệu được hỗ trợ:

- Quota 5 giờ.
- Quota tuần.
- Phần trăm đã sử dụng.
- Phần trăm còn lại.
- Thời điểm reset.
- Thời gian còn lại đến reset.
- Trạng thái quota.
- Thời điểm cập nhật dữ liệu.

Không tự suy diễn phần trăm quota nếu nguồn dữ liệu không cung cấp.

### FR-04: Account Test Request

Cho phép gửi một request kiểm thử thủ công đến tài khoản được lựa chọn.

Yêu cầu:

- Chỉ sử dụng tài khoản được chỉ định.
- Không tự động chuyển tài khoản.
- Không fallback sang API bên thứ ba.
- Không truy cập hoặc chỉnh sửa project của người dùng.
- Không thực hiện tool call.
- Không tự động retry khi hết quota.
- Hiển thị kết quả và trạng thái request.

### FR-05: Quota Comparison

Quy trình kiểm thử:

1. Đọc quota trước request.
2. Gửi một request kiểm thử do người dùng yêu cầu.
3. Đọc lại quota.
4. So sánh kết quả.
5. Hiển thị thay đổi về mức sử dụng và thời điểm reset.
6. Lưu kết quả vào lịch sử.

Không cam kết request sẽ tiêu thụ chính xác 1% quota hoặc bắt đầu một cửa sổ quota mới.

### FR-06: History

Lưu lịch sử:

- Kiểm tra quota.
- Request kiểm thử.
- Thay đổi thời điểm reset.
- Lỗi xác thực.
- Lỗi giới hạn sử dụng.

### FR-07: Logout

- Xóa thông tin xác thực cục bộ của tài khoản được chọn.
- Không ảnh hưởng tài khoản khác.
- Yêu cầu xác nhận trước khi xóa.
- Cho phép giữ lại lịch sử quota.

## 4. CLI Commands

```bash
# Đăng nhập tài khoản
gpt-quota login

# Danh sách tài khoản
gpt-quota accounts

# Đổi alias
gpt-quota alias account01 personal

# Kiểm tra quota một tài khoản
gpt-quota status --account personal

# Kiểm tra quota tất cả tài khoản
gpt-quota status --all

# Kiểm thử tài khoản
gpt-quota test --account personal

# Xem lịch sử
gpt-quota history --account personal

# Đăng xuất
gpt-quota logout --account personal

# Kiểm tra môi trường
gpt-quota doctor
```

## 5. Project Structure

```text
gpt-quota-manager/
├── src/
│   ├── cli/
│   │   ├── commands/
│   │   └── index.ts
│   ├── core/
│   │   ├── auth/
│   │   ├── accounts/
│   │   ├── quota/
│   │   └── diagnostics/
│   ├── providers/
│   │   ├── provider.interface.ts
│   │   └── codex/
│   ├── storage/
│   ├── security/
│   ├── config/
│   ├── types/
│   └── utils/
├── tests/
│   ├── unit/
│   └── integration/
├── docs/
│   ├── SPEC.md
│   ├── ARCHITECTURE.md
│   └── SECURITY.md
├── .agent/
│   ├── context/
│   ├── tasks.md
│   └── handoff.md
├── AGENTS.md
├── CLAUDE.md
├── README.md
├── package.json
├── tsconfig.json
└── .gitignore
```

## 6. Local Storage

Windows:

```text
%LOCALAPPDATA%\gpt-quota-manager\
```

macOS:

```text
~/Library/Application Support/gpt-quota-manager/
```

Linux:

```text
~/.local/share/gpt-quota-manager/
```

SQLite chỉ lưu metadata, quota và lịch sử.

Thông tin xác thực phải được lưu riêng bằng cơ chế bảo mật phù hợp với hệ điều hành.

## 7. Error Handling

| Error | Hành động |
|---|---|
| HTTP 401 | Kiểm tra phiên xác thực |
| HTTP 403 | Hiển thị lỗi quyền truy cập |
| HTTP 429 | Hiển thị thông tin giới hạn và thời điểm reset nếu có |
| HTTP 500 | Báo lỗi upstream |
| Network timeout | Báo lỗi kết nối |
| Invalid account | Yêu cầu chọn lại tài khoản |
| Unsupported quota | Hiển thị N/A |

Không thực hiện retry vô hạn hoặc tự động chuyển sang tài khoản khác.

## 8. Security Requirements

- Không ghi access token hoặc refresh token vào log.
- Không commit thông tin xác thực lên Git.
- Không truyền token đến dịch vụ bên thứ ba.
- Không lưu mật khẩu ChatGPT.
- Không hardcode OAuth credentials.
- Không sử dụng endpoint chưa được xác minh.
- Không thực hiện request nền để tiêu thụ quota.
- Không triển khai cơ chế né tránh giới hạn sử dụng.

## 9. Implementation Roadmap

### Phase 0 — Technical Discovery

- Nghiên cứu cơ chế xác thực được Codex hỗ trợ.
- Xác minh khả năng cô lập phiên xác thực theo tài khoản.
- Xác minh nguồn dữ liệu quota được hỗ trợ.
- Xác minh khả năng gửi request kiểm thử độc lập.
- Xác minh ý nghĩa của thời điểm reset.
- Ghi nhận các giới hạn kỹ thuật vào ADR.

Không giả định các endpoint hoặc hành vi chưa được kiểm chứng.

### Phase 1 — MVP

- CLI framework.
- Authentication.
- Account management.
- Quota monitoring.
- Manual test request.
- Quota comparison.
- Local storage.
- Error handling.
- Unit tests.
- README hướng dẫn Windows và macOS.

### Phase 2 — Enhancements

- Dashboard quản lý tài khoản.
- Biểu đồ lịch sử quota.
- Thông báo khi quota được khôi phục.
- Export JSON/CSV.
- Tích hợp tùy chọn với AI Coding Stack.

## 10. Definition of Done

- Đăng nhập được tài khoản hợp lệ.
- Quản lý được nhiều tài khoản độc lập.
- Kiểm thử đúng tài khoản được chọn.
- Không xảy ra cross-account fallback.
- Hiển thị quota và reset time nếu nguồn dữ liệu hỗ trợ.
- Không rò rỉ thông tin xác thực.
- Build, lint, typecheck và tests đều pass.
- Hoạt động trên Windows và macOS.
- Có tài liệu cài đặt và sử dụng đầy đủ.
- Các giới hạn kỹ thuật được ghi nhận rõ ràng.

## FR-08: Automated Task Scheduler

### Mục tiêu

Cho phép người dùng thiết lập lịch tự động kiểm tra trạng thái xác thực, quota và thời điểm khôi phục quota của từng tài khoản AI.

### Functional Requirements

- Tạo, chỉnh sửa, xóa lịch chạy.
- Bật hoặc tắt từng lịch.
- Hỗ trợ chạy một lần, hằng ngày, hằng tuần và Cron Expression.
- Hỗ trợ timezone, mặc định Asia/Ho_Chi_Minh.
- Mỗi tài khoản có thể có nhiều lịch chạy.
- Cho phép thực thi tác vụ ngay lập tức (Run Now).
- Hiển thị thời điểm chạy gần nhất và lần chạy tiếp theo.
- Lưu lịch sử thực thi và thông tin lỗi.
- Thông báo khi quota được khôi phục.
- Tự động khôi phục lịch sau khi ứng dụng khởi động lại.

### Execution Rules

- Chỉ thực thi trên tài khoản được cấu hình.
- Không tự động fallback sang tài khoản hoặc provider khác.
- Không chạy trùng lặp tác vụ.
- Có cơ chế execution lock và idempotency.
- Có timeout cho mỗi lần thực thi.
- Không retry liên tục khi gặp HTTP 429.
- Tạm dừng lịch khi xác thực không còn hợp lệ.
- Không tự động chạy bù hàng loạt khi hệ thống offline.
- Không tự động gửi request chỉ nhằm tiêu thụ quota hoặc thao túng chu kỳ reset.
- Request kiểm thử model phải được người dùng chủ động thực hiện.
- Không ghi thông tin xác thực vào execution logs.

### Supported Job Types

- CHECK_QUOTA
- CHECK_AUTH
- CHECK_RESET_STATUS
- SEND_NOTIFICATION

### Definition of Done

- Scheduler hoạt động chính xác theo timezone.
- Lịch chạy được lưu bền vững.
- Không thực thi trùng lặp.
- Không sử dụng nhầm tài khoản.
- Có thể khôi phục lịch sau khi restart.
- Có đầy đủ execution logs và unit tests.


# Danh sách lịch
qpilot schedule list

# Tạo lịch kiểm tra quota lúc 7h sáng
qpilot schedule add \
  --account personal \
  --type check-quota \
  --cron "0 7 * * *"

# Chạy ngay
qpilot schedule run JOB_ID

# Tạm dừng
qpilot schedule disable JOB_ID

# Bật lại
qpilot schedule enable JOB_ID

# Xóa lịch
qpilot schedule delete JOB_ID

# Lịch sử thực thi
qpilot schedule history

# Khởi động scheduler
qpilot daemon start

# Dừng scheduler
qpilot daemon stop

# Kiểm tra trạng thái
qpilot daemon status
## Phần mở rộng được người dùng ủy quyền — Scheduled model test

Feature010 bổ sung lịch kiểm thử do chủ ứng dụng tạo rõ ràng từ menu tài khoản. Đây là ngoại lệ có chủ đích cho quy tắc request kiểm thử thủ công: lịch luôn gắn một tài khoản, mặc định chạy một lần, có thể lặp hằng ngày theo `Asia/Ho_Chi_Minh (UTC+7)`, dùng đúng thao tác kiểm thử hiện có và cảnh báo tiêu thụ quota. Không hỗ trợ prompt tùy ý, retry, fallback hoặc chạy bù hàng loạt; lịch dừng khi tài khoản mất xác thực.
