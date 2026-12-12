FROM --platform=$BUILDPLATFORM golang:1.27.0-alpine@sha256:4c9fe60190a2a3350ddc51de80d0224b8a6698d12bdfc999fee45ea9d6c46dbc AS build

ENV GOTOOLCHAIN=local
WORKDIR /src
COPY upstream/bit_chord/backend/go.mod upstream/bit_chord/backend/go.sum ./
RUN go mod download && go mod verify
COPY upstream/bit_chord/backend/ ./
COPY NOTICE upstream/bit_chord/LICENSE /out/licenses/

ARG TARGETOS
ARG TARGETARCH
RUN CGO_ENABLED=0 GOOS="$TARGETOS" GOARCH="$TARGETARCH" \
      go build -mod=readonly -trimpath -buildvcs=false -ldflags="-s -w" -o /out/breezze-listen-together . \
    && cp "$(go env GOROOT)/LICENSE" /out/licenses/Go.txt \
    && cp "$(go list -m -f '{{.Dir}}' github.com/gorilla/websocket)/LICENSE" /out/licenses/Gorilla-WebSocket.txt \
    && cp "$(go list -m -f '{{.Dir}}' github.com/redis/go-redis/v9)/LICENSE" /out/licenses/Go-Redis.txt \
    && cp "$(go list -m -f '{{.Dir}}' github.com/cespare/xxhash/v2)/LICENSE.txt" /out/licenses/xxhash.txt \
    && cp "$(go list -m -f '{{.Dir}}' go.uber.org/atomic)/LICENSE.txt" /out/licenses/Uber-Atomic.txt \
    && cp "$(go list -m -f '{{.Dir}}' golang.org/x/sys)/LICENSE" /out/licenses/Go-x-sys.txt \
    && cp "$(go list -m -f '{{.Dir}}' golang.org/x/sys)/PATENTS" /out/licenses/Go-x-sys-PATENTS.txt \
    && chmod 0755 /out/licenses && chmod 0444 /out/licenses/*

FROM scratch
LABEL org.opencontainers.image.source="https://github.com/octobergang17/Breezze"
LABEL org.opencontainers.image.title="Breezze Listen Together"
COPY --from=build --chmod=0555 /out/breezze-listen-together /breezze-listen-together
COPY --from=build /out/licenses/ /licenses/
COPY --from=build /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
USER 65532:65532
EXPOSE 8000
ENTRYPOINT ["/breezze-listen-together"]
