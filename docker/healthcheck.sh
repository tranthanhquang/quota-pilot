#!/bin/sh
set -eu
[ "$(timeout 3s secret-tool lookup application gpt-quota-manager purpose readiness 2>/dev/null)" = ready ]
exec node --input-type=module -e 'try { const r = await fetch(`http://127.0.0.1:${process.env.GPT_QUOTA_WEB_PORT || 8787}/health`, {signal: AbortSignal.timeout(2000)}); process.exit(r.ok ? 0 : 1); } catch { process.exit(1); }'
