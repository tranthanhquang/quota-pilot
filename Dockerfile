# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
COPY web ./web
COPY scripts/copy-web.mjs ./scripts/copy-web.mjs
RUN npm run build && npm prune --omit=dev

FROM node:24-bookworm-slim AS runtime
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates dbus gnome-keyring libsecret-tools tini util-linux \
    && rm -rf /var/lib/apt/lists/* \
    && npm install --global @openai/codex@0.180.0 \
    && npm cache clean --force \
    && install -d -o node -g node -m 0700 /data
WORKDIR /app
COPY --from=build /app/dist ./dist
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./package.json
COPY --chmod=755 docker/entrypoint.sh /usr/local/bin/quota-container
COPY --chmod=755 docker/healthcheck.sh /usr/local/bin/quota-healthcheck
COPY --chmod=755 docker/gpt-quota.sh /usr/local/bin/gpt-quota
ENV NODE_ENV=production \
    GPT_QUOTA_HOME=/data/gpt-quota-manager \
    XDG_DATA_HOME=/data/desktop \
    XDG_RUNTIME_DIR=/tmp/gpt-quota-runtime \
    GPT_QUOTA_WEB_HOST=0.0.0.0 \
    DBUS_SESSION_BUS_ADDRESS=unix:path=/tmp/gpt-quota-runtime/bus
USER node
ENTRYPOINT ["/usr/bin/tini", "--", "/usr/local/bin/quota-container"]
