# Security — Phase 1

## Trust boundaries

Codex app-server cục bộ chỉ dùng stdio; ứng dụng không tự triển khai OAuth hay HTTP quota endpoints của nhà cung cấp. Web UI dùng HTTP riêng trên localhost như mô tả bên dưới. Chỉ Codex giao tiếp tới dịch vụ chính thức. Codex binary, OS credential store và chính sách quản trị là trust boundary. Tool không thể bảo vệ trước user cùng OS account có quyền thay binary, can thiệp process/keyring hoặc sửa file giữa hai syscall.

Windows npm shim được gọi qua cmd.exe với một trong hai command cố định (server/version); không nội suy account, alias, URL hay prompt vào shell. RPC teardown dùng taskkill theo PID của child với /t để dọn cây tiến trình. Cơ chế Windows đã có kiểm tra command construction; execution thực tế vẫn là release gate.

Mỗi local UUID có CODEX_HOME riêng, canonical path ổn định và lock độc quyền. Bắt buộc keyring; từ chối config effective không phải ChatGPT/OpenAI hoặc custom endpoint. Child environment dùng allowlist OS/process essentials, loại API/access tokens, workload identity, NODE_OPTIONS và endpoint overrides. Không chuyển mật khẩu/token qua application. Tôn trọng admin requirements; không sửa global settings/hook/provider.

`configRequirements/read` được kiểm trước manual thread; hooks/managed directories hiện hữu chặn test với MANAGED_HOOKS. `isolatedDynamicTools` phải được server xác nhận; dynamic tools/environments rỗng, ephemeral, explicit instructions, không inherited instruction sources, official provider. Từ chối server tool/approval requests. Không fallback sang executor/HTTP/provider khác nếu cơ chế không tương thích. Managed policy có thể thay đổi ngoài vòng đời request; không chứng nhận chống một quản trị viên đang thay cấu hình đồng thời.

## Local storage

Metadata/history chứa thông tin cá nhân tối thiểu (email/local ID/plan/timestamps) và quota. DB không chứa credentials, OAuth URLs, raw RPC, raw upstream errors hoặc model response. Unix root/profile mode 0700, config/DB/locks 0600; CLI umask 077 bảo vệ SQLite auxiliary files. Windows dựa trên ACL private user profile và credential manager; chmod không thay ACL. Không đặt GPT_QUOTA_HOME ở public/shared path hoặc ancestor symlink do người khác điều khiển.

SQLite SQL có parameters, FK/cascade và transactions. Snapshot/history được lưu cùng transaction; successful-request metadata và test outcome cùng transaction. Logout giữ lịch sử mặc định, remove xóa record/history sau provider logout thành công. Không tự truy cập, di chuyển hoặc xóa kho secrets của Codex. Không backup/share profile như file thông thường; nếu đổi data path, đăng nhập lại profile mới và logout profile cũ tại đúng path.

## Logs and failures

Pino chỉ nhận error code và thông báo cố định. Child stderr bị discard, stdout protocol chỉ được validate trong memory. Lỗi upstream được phân loại rồi loại bỏ nội dung. Terminal control bytes bị lọc khi hiển thị text. Không debug bằng cách ghi toàn bộ environment, auth.json, keyring, config layers hoặc payload OAuth vào log. URL đăng nhập là capability nhạy cảm: chỉ hiển thị cho người dùng trong flow chủ động, không persist.

401 đặt phiên expired; 403 báo quyền, 429 báo giới hạn, 5xx báo upstream, timeout/network có thông báo an toàn. Không retry/chuyển account trong application. Built-in Codex transport không retry HTTP 429; internal transient network/refresh handling vẫn do Codex sở hữu. Không bảo đảm số lượng HTTP attempts. Không suy ra quyền dùng/quota recovered từ phần trăm hoặc clock.

## Lock recovery

Mỗi `profiles/<UUID>/.operation.lock` được tạo bằng exclusive open và giữ qua login/check/test/logout. File ghi PID/time, không có secret. Lỗi được cleanup trong finally; SIGINT/SIGTERM ngắt RPC để cleanup. SIGKILL/power loss có thể để lock cũ. Không tự phá lock theo tuổi/PID vì có thể trùng PID hoặc command vẫn chạy trên máy khác.

Khi LOCKED: kiểm tra tiến trình sở hữu bằng công cụ OS và đóng command đó trước. Chỉ xóa đúng `.operation.lock` của profile sau khi xác nhận không còn process sử dụng; không xóa thư mục profile/DB để chữa lock. Không thao tác với credential store của tài khoản khác.

## Verification boundaries

Unit/integration offline xác minh contract và file/process/SQLite boundaries, không chứng minh OpenAI đã cấp quota hoặc đăng nhập thật. Real unauthenticated Codex smoke không ghi credentials/gửi inference. OS keyring thực, OAuth, provider request hai tài khoản và Windows execution là gates riêng trong task/handoff. Không đưa credentials vào CI; không thêm test tự động tiêu thụ quota.

## Docker/VPS

[Docker guide](DOCKER.md) mô tả container non-root giữ private D-Bus và GNOME keyring, mã hóa file keyring bằng passphrase lấy từ mounted secret. Application vẫn bắt buộc keyring; không bật file/auto/plaintext auth fallback. Data volume giữ profiles/SQLite và encrypted keyring ở đường dẫn ổn định. Chỉ một container được sở hữu volume qua flock; các lệnh sử dụng docker compose exec. Không mount global auth, host D-Bus hoặc Docker socket vào container. Runtime root read-only, chỉ /data và /tmp writable; không public listener.

Passphrase không nằm trong image/env/args. Compose local secrets là bind mount file trên host, không tự mã hóa file đó; bảo vệ bằng private parent directory, backup/passphrase management và chỉ cấp quyền Docker cho admin đáng tin. Container UID1000, host root và người có quyền Docker đều có thể truy cập dữ liệu lúc keyring mở; volume encryption không chống admin đang kiểm soát host. Không hứa memory locking trong container drop-all-capabilities; host swap/core-dump policy thuộc quản trị VPS.

Device login chỉ hiển thị verificationUrl và userCode trong terminal của người chủ động gọi --device-auth; không log/persist mã. Mở browser trên máy cá nhân, không cần cổng OAuth callback trên VPS. Không tiếp nhận mật khẩu ChatGPT trong container, không tự dùng browser fallback khi device codes bị policy chặn. Chứng cứ test keyring persistence không thay thế login/quota/model thực.

Browser UI local bổ sung theo yêu cầu: chỉ authUrl mới do Codex tạo được chuyển qua task owner-authenticated, không lưu URL/state vào DB/log/browser storage. Code web device dispatch/render/copy giữ/comment; CLI/provider device flow vẫn có test. Browser login giữ khóa dùng chung `.browser-login/.operation.lock` trước tạo metadata/logout vì callback dùng chung một cổng, thêm per-profile lock như cũ. Không xóa lock khi còn tác vụ chạy; SIGKILL/power loss áp dụng quy tắc lock hiện có.

Explicit `compose.browser.yaml` chỉ publish loopback1457 tới bridge1456; blocker127.0.0.1:1455 trong container khiến Codex tự chọn registered fallback1457, không chạm host1455 của ứng dụng khác. Bridge chỉ GET /auth/callback,/success tới fixed127.0.0.1:1457, kiểm Host/size/timeouts, không forward Cookie/Authorization, không access log, no-store/no-referrer. Codex giữ state/PKCE/exchange/refresh/keyring; không có custom token endpoint/public callback/copy browser credentials. HTTP200 của trang lỗi Codex không phải đã xác thực; chỉ matching login completion + identity hợp lệ mới cập nhật trạng thái. Xem [browser local](BROWSER-LOGIN.md).

Login403 follow-up: lỗi đúng `device code request failed with status 403` được phân loại DEVICE_AUTH_FORBIDDEN, trước xác minh tài khoản; bare403 giữ FORBIDDEN và không tự suy ra nguyên nhân địa lý. Actual source-verified diagnostic trên VPS trả unsupported_country_region_territory; đây là blocker truy cập từ phía OpenAI, không được khắc phục bằng bypass địa lý/proxy/provider/TLS hoặc lấy credential khác. UI dừng spinner/aria-busy và ẩn link/mã transient khi thất bại; không retry/fallback, không đánh dấu đã xác thực. Xem [chẩn đoán](LOGIN-TROUBLESHOOTING.md).

## Web owner boundary

Web UI mới dùng cùng core/locks/keyring. Static HTML public chỉ là màn hình khóa; API account/history/device instructions yêu cầu Bearer owner key. Key 32 byte ngẫu nhiên được publish nguyên vẹn bằng hard link atomic vào private data-root/web-access-token (0600), không SQL/env/URL/log/image. Chỉ lệnh web-token chủ động hiển thị key. Browser giữ key trong memory, không cookie/local/sessionStorage; đây là single-owner capability, không hệ thống user/tenant/RBAC.

HTTP guard kiểm Host localhost/127.0.0.1 với đúng port, Origin cùng nguồn và fetch metadata. API body JSON <=4KiB, Zod strict, 8 active tasks/64 records, async errors chỉ code/message cố định. CSP self-only, no external assets/inline script, no embedding, no sniffing/cache; dynamic data dùng textContent. Test/logout/remove yêu cầu confirmed=true; frontend cũng yêu cầu xác nhận rõ ràng. Page load/refresh reads cache only, không gọi model/quota upstream. Job polling chỉ đọc local state. Login instruction bị xóa khi job kết thúc, model response không thêm vào DB/history.

Public HTTPS follow-up: chỉ khi cấu hình GPT_QUOTA_WEB_ORIGIN hợp lệ, guard chấp nhận thêm Host của đúng canonical HTTPS origin đó. Origin HTTP, domain khác, cross-site fetch hoặc Host spoof qua forwarded headers vẫn bị từ chối; local origins không được dùng lẫn với public origin. Không trust Forwarded/X-Forwarded-* để quyết định quyền, không wildcard CORS, không loại bỏ Bearer. Proxy Caddy chỉ định quota.example.com, TLS80→443, app8787 giữ loopback/private Docker network. Proxy không ghi access log; certificate/account state nằm trong volume riêng, cần bảo vệ private keys như secrets. Xem [triển khai HTTPS](HTTPS.md).

Docker web bind container interface nhưng host publish loopback-only8787; base VPS dùng SSH tunnel, bản domain bổ sung Caddy HTTPS riêng theo cấu hình trên. Không tuyên bố đã kiểm thử xâm nhập/internet hardening toàn diện. Owner key không bảo vệ trước host admin, XSS nếu sau này thêm unsafe rendering hoặc untrusted browser extensions. Cần giữ secret/key riêng tư. Health không xác nhận ChatGPT login hoặc certificate ngoài VPS. Đóng tab/dialog không hủy tác vụ server đã được xác nhận; chỉ hết hạn/hoàn tất theo deadline provider. Xem WEB.md để vận hành và giới hạn kiểm thử.

Login completion follow-up: server-generated attempt UUID is committed atomically with successful identity metadata in existing login history JSON. Owner-authenticated task polling may recover only that exact committed attempt while its account remains authenticated, never from alias/current login alone. UUID is an application correlation ID, not OAuth state/code/token; auth URLs remain transient. No migration or credential export. UI initiates one quota-only status read after confirmed login (no inference/retry); page-load polling remains local-only. Authentication and subsequent refresh errors are distinct.

## Scheduled model tests

Feature010 adds owner-authenticated schedule metadata only: account UUID, selected timezone and UTC run time, recurrence and last safe status. At execution the scheduler reuses AccountService.test and its existing profile lock/identity/quota/history boundaries. The UI warns that a scheduled run sends a real request and may consume quota. Missed work is skipped rather than replayed in a burst; unauthenticated accounts pause schedules; no prompt/token/raw response is persisted by the scheduler, no retry/fallback is added.

## Owner token TTL and request abuse controls

The web owner token is a random 32-byte hex capability with a 24-hour file-mtime TTL. On startup/explicit `web-token` retrieval, an expired token is atomically rotated; the running server rejects requests at expiry with `TOKEN_EXPIRED`. The token file remains private0600 and is never put in SQL, URL, logs or browser storage. Operators should restart the web container after rotation so the process loads the new value.

HTTP has a per-client120 requests/minute in-memory limit with `Retry-After:60`, JSON body4KiB, request/header timeouts, strict Host/Origin/fetch metadata and bounded task queue. Duplicate status/test/logout/remove tasks for the same account are rejected while the first remains active; account/profile locks still protect the core. These controls reduce application-level abuse and accidental repeated clicks; they do not claim volumetric DDoS protection, which requires firewall/WAF/provider controls.


### Explicit owner-token rotation

Operators can rotate immediately with `gpt-quota web-token --rotate`. Restart the web container afterward because the running process keeps the token loaded in memory until restart. The old token is then rejected; the keyring secret and SQLite volume are unchanged.
