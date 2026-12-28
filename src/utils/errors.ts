export type ErrorCode = 'AUTH' | 'FORBIDDEN' | 'DEVICE_AUTH_FORBIDDEN' | 'RATE_LIMIT' | 'UPSTREAM' | 'TIMEOUT' | 'NETWORK' | 'PROTOCOL' | 'UNSUPPORTED' | 'INVALID_ACCOUNT' | 'INVALID_INPUT' | 'STORAGE' | 'LOCKED' | 'CONFIRMATION' | 'IDENTITY' | 'CODEX_MISSING' | 'MANAGED_HOOKS';

const messages: Record<ErrorCode, string> = {
  AUTH: 'Phiên ChatGPT không hợp lệ. Chạy login --account <id hoặc alias> để đăng nhập lại.',
  FORBIDDEN: 'Codex/OpenAI từ chối truy cập (403). Kiểm tra quyền, chính sách truy cập và khu vực/IP của máy chạy ứng dụng.',
  DEVICE_AUTH_FORBIDDEN: 'OpenAI từ chối tạo mã đăng nhập từ máy chạy ứng dụng (403), trước bước xác minh tài khoản. Liên hệ hỗ trợ OpenAI để kiểm tra khu vực/IP VPS. Đăng nhập chưa được thực hiện.',
  RATE_LIMIT: 'Đã chạm giới hạn sử dụng (429). Xem quota/reset trong status; không tự động thử lại.',
  UPSTREAM: 'Dịch vụ Codex gặp lỗi upstream. Không tự động thử lại.',
  TIMEOUT: 'Hết thời gian chờ Codex. Kiểm tra kết nối; không tự động gửi lại request.',
  NETWORK: 'Không thể kết nối Codex. Kiểm tra mạng và chứng chỉ hệ thống.',
  PROTOCOL: 'Phản hồi Codex không hợp lệ hoặc không tương thích. Kiểm tra phiên bản 0.180.0.',
  UNSUPPORTED: 'Codex không xác nhận cơ chế được yêu cầu. Nâng cấp/kiểm tra phiên bản 0.180.0; không dùng cơ chế thay thế.',
  INVALID_ACCOUNT: 'Không tìm thấy tài khoản. Chọn ID hoặc alias trong accounts.',
  INVALID_INPUT: 'Tham số không hợp lệ.',
  STORAGE: 'Không thể truy cập dữ liệu cục bộ hoặc OS keyring. Kiểm tra quyền và credential store.',
  LOCKED: 'Tài khoản đang được một tiến trình sử dụng. Không tự động phá lock; xem SECURITY.md.',
  CONFIRMATION: 'Chưa xác nhận thao tác. Dùng terminal tương tác hoặc --yes để xác nhận rõ ràng.',
  IDENTITY: 'Danh tính ChatGPT khác tài khoản đã lưu hoặc không thể xác minh. Thêm profile riêng cho tài khoản khác.',
  CODEX_MISSING: 'Không chạy được Codex CLI. Cài @openai/codex phiên bản 0.180.0 và chạy doctor.',
  MANAGED_HOOKS: 'Managed hooks đang được cấu hình. Không gửi request kiểm thử; cần quản trị viên xác minh chính sách, không bypass hooks.',
};

export class AppError extends Error {
  constructor(public readonly code: ErrorCode) { super(messages[code]); }
}

export function safeError(error: unknown): AppError {
  return error instanceof AppError ? error : new AppError('STORAGE');
}

// Classify upstream text without exposing or persisting its contents.
export function upstreamError(value: unknown): AppError {
  const text = JSON.stringify(value) ?? '';
  if (/\b401\b|unauthorized/i.test(text)) return new AppError('AUTH');
  if (/device code request failed with status 403\b/i.test(text)) return new AppError('DEVICE_AUTH_FORBIDDEN');
  if (/\b403\b|forbidden|permission.denied/i.test(text)) return new AppError('FORBIDDEN');
  if (/\b429\b|usageLimitExceeded|rateLimitExceeded|quota.exceeded/i.test(text)) return new AppError('RATE_LIMIT');
  if (/\b5\d\d\b|internalServerError|serverOverloaded/i.test(text)) return new AppError('UPSTREAM');
  if (/keyring|credential.store|secret.service/i.test(text)) return new AppError('STORAGE');
  if (/not authenticated|not logged in|refresh.token|authentication/i.test(text)) return new AppError('AUTH');
  if (/timed?.?out|timeout/i.test(text)) return new AppError('TIMEOUT');
  if (/network|connection|dns|tls/i.test(text)) return new AppError('NETWORK');
  if (/unsupported|unknown method|invalid params|experimental|-32601|-32602/i.test(text)) return new AppError('UNSUPPORTED');
  return new AppError('UPSTREAM');
}

export function terminalText(text: string): string {
  // Strip terminal control bytes from untrusted display text.
  // eslint-disable-next-line no-control-regex
  return text.replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, '').slice(0, 8000);
}
