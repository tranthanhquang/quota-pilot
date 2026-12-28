# HTTPS subdomain on the authorized VPS

2026-12-27. User delegates VPS work and handles Namecheap DNS. Final hostname is **quota.example.com**, not the apex. Public VPS IPv4 verifiedVPS_PUBLIC_IP; supplied SSH targetVPS_PRIVATE_IP is Tailscale and must not be used in public DNS. No Git repository/HEAD exists.

Acceptance: Docker Caddy reverse proxy on available TCP80/443, automatic publicly trusted HTTPS and renewal using persistent certificate volumes, HTTP→HTTPS redirect; application accepts only configured canonical HTTPS origin plus existing localhost origins. Preserve strict Host/Origin/fetch-metadata checks, owner Bearer authentication and core account/provider behavior. Do not trust arbitrary forwarded headers. Missing/invalid configured origin must not silently enable wildcard access. Existing loopback8787 remains for health/SSH access.

Preserve original project quota-pilot, data volume, canonical /data and original unlock secret/access key/accounts/history. Keep previous release/image for rollback. No DNS/account changes by agent, wildcard/apex/www publication, ChatGPT login/model request or unrelated service changes. Current wg-easy ID/start/restarts/health must remain unchanged. Secret files excluded from source/archive/image/log.

DONE requires build/lint/typecheck, targeted security and HTTP regression tests, real Caddy config validation and actual VPS health/HTTPS/auth/Host/Origin/static checks and persistence comparison. If DNS/CAA/provider ingress prevents a certificate or external HTTPS, record PARTIAL/BLOCKED with concrete evidence; never claim TLS success using insecure curl or a self-signed certificate.
