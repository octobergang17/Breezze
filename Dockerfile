# Access-controlled Breezze web preview. The room service is built separately.
FROM node:22-bookworm-slim@sha256:bb1bfa8eeb0ecbb463fc52f1b689d147b73f53cc57ab6cf0d22eb27504e27070 AS web
WORKDIR /web
COPY upstream/bit_chord/web/ ./
RUN corepack enable
ARG VITE_BREEZZE_WEB_ORIGIN
ARG VITE_PARTY_SERVER_URL
ENV BITCHORD_SITE_ORIGINS=${VITE_BREEZZE_WEB_ORIGIN} DISCORD_PRESENCE=0
RUN node -e 'for (const name of ["VITE_BREEZZE_WEB_ORIGIN", "VITE_PARTY_SERVER_URL"]) { const value = process.env[name]; let url; try { url = new URL(value); } catch {} if (!url || url.protocol !== "https:" || value !== url.origin) throw new Error(name + " must be a bare HTTPS origin"); }' \
    && pnpm --filter @bitchord/app... --filter @bitchord/extension... install --frozen-lockfile \
    && pnpm run build:site \
    && printf 'ready\n' > app/dist/ready.txt

FROM nginxinc/nginx-unprivileged:1.30-alpine@sha256:f5116ed4606f3eb015dd4a8e28cb9b351476dc0ad4bc6e9f93b19cec130cdf03
USER root
RUN apk add --no-cache apache2-utils
COPY --from=web --chown=101:101 /web/app/dist/ /usr/share/nginx/html/
COPY --chmod=0644 LICENSE NOTICE /usr/share/nginx/html/licenses/
COPY --chmod=0644 upstream/bit_chord/LICENSE /usr/share/nginx/html/licenses/BitChord.txt
COPY --chmod=0444 deploy/web-preview/nginx.conf /etc/breezze-preview.conf
COPY --chmod=0555 deploy/web-preview/start.sh /usr/local/bin/start-breezze-preview
USER 101
ENV PORT=8080
EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/start-breezze-preview"]
