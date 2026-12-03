# Protected staging image, not a public production release.
FROM node:22-bookworm-slim AS web
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
ARG VITE_BREEZZE_SUPABASE_URL
ARG VITE_BREEZZE_SUPABASE_PUBLISHABLE_KEY
RUN npm run build

FROM python:3.13-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
RUN apt-get update && apt-get install -y --no-install-recommends nginx apache2-utils ca-certificates && rm -rf /var/lib/apt/lists/* && groupadd --system breezze && useradd --system --gid breezze --home-dir /app breezze
WORKDIR /app
COPY services/ytmusicapi_gateway/requirements.txt /tmp/requirements.txt
RUN pip install --no-cache-dir -r /tmp/requirements.txt
COPY services /app/services
COPY --from=web /app/dist /app/dist
COPY deploy/nginx-staging.conf /app/nginx-staging.conf
COPY deploy/start-staging.sh /app/start-staging.sh
RUN chmod 0555 /app/start-staging.sh
USER breezze
ENV PORT=8080 BREEZZE_GATEWAY_PORT=8765
EXPOSE 8080
ENTRYPOINT ["/app/start-staging.sh"]
