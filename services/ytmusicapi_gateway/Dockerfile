# Minimal image for the Breezze public metadata gateway (loopback / private use only).
FROM python:3.13-slim

WORKDIR /app

# System deps kept minimal
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --system breezze && useradd --system --gid breezze --home-dir /app breezze

COPY services/ytmusicapi_gateway/requirements.txt /app/services/ytmusicapi_gateway/requirements.txt
RUN pip install --no-cache-dir -r /app/services/ytmusicapi_gateway/requirements.txt

COPY services/ /app/services/

USER breezze
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
ENV BREEZZE_GATEWAY_PORT=8765
ENV BREEZZE_GATEWAY_HOST=127.0.0.1

# Never publish this port publicly. Use host networking or a private network only.
EXPOSE 8765

CMD ["python", "-m", "services.ytmusicapi_gateway.server"]
