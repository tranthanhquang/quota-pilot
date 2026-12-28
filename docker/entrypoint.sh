#!/bin/bash
set -euo pipefail
umask 077

password_file=/run/secrets/keyring_password
if [[ ! -r "$password_file" ]] || [[ $(wc -c < "$password_file") -lt 32 ]]; then
  printf '%s\n' 'Keyring unlock secret missing/unreadable or shorter than 32 bytes.' >&2
  exit 1
fi
mkdir -p "$GPT_QUOTA_HOME" "$XDG_DATA_HOME" "$XDG_RUNTIME_DIR"
chmod 700 /data "$GPT_QUOTA_HOME" "$XDG_DATA_HOME" "$XDG_RUNTIME_DIR"

# One Secret Service owner per data volume, including across different containers.
exec 9>/data/.container.lock
if ! flock --exclusive --nonblock 9; then
  printf '%s\n' 'This data volume is already owned by another container; use docker compose exec.' >&2
  exit 73
fi

pids=()
cleanup() {
  trap - EXIT INT TERM
  for pid in "${pids[@]}"; do kill "$pid" 2>/dev/null || true; done
  for pid in "${pids[@]}"; do wait "$pid" 2>/dev/null || true; done
}
trap cleanup EXIT
trap 'exit 0' INT TERM

dbus-daemon --session --nofork --address="$DBUS_SESSION_BUS_ADDRESS" >/dev/null 2>&1 &
pids+=("$!")
for attempt in {1..50}; do
  [[ -S "$XDG_RUNTIME_DIR/bus" ]] && break
  sleep 0.1
done
if [[ ! -S "$XDG_RUNTIME_DIR/bus" ]]; then
  printf '%s\n' 'Private D-Bus could not start.' >&2
  exit 1
fi

gnome-keyring-daemon --foreground --unlock --components=secrets \
  --control-directory="$XDG_RUNTIME_DIR/keyring" < "$password_file" >/dev/null 2>&1 &
pids+=("$!")

# This public readiness marker exercises storage without touching Codex credentials.
if ! printf 'ready' | timeout 10s secret-tool store --label='GPT Quota Manager readiness' \
  application gpt-quota-manager purpose readiness >/dev/null 2>&1; then
  printf '%s\n' 'Keyring could not unlock/store. Check the original secret; existing data was not reset.' >&2
  exit 1
fi
node /app/dist/web/index.js &
pids+=("$!")
printf '%s\n' 'GPT Quota Manager starting at http://localhost:8787. Get access key with docker compose exec quota gpt-quota web-token.'
wait -n "${pids[@]}"
exit 1
