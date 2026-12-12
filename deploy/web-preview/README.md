# Protected web preview

The root Dockerfile packages the active BitChord web workspace and Breezze browser companion. It serves static web assets behind the existing operator sign-in. The Listen Together room service uses its own image and HTTPS endpoint.

Build from the repository root with the intended private preview origin and the Breezze-controlled room origin. Both values must be bare HTTPS origins and become public metadata in the bundle. The test hostnames below are reserved for local container acceptance.

```sh
docker build -t breezze-protected-web \
  --build-arg VITE_BREEZZE_WEB_ORIGIN=https://preview.example.test \
  --build-arg VITE_PARTY_SERVER_URL=https://listen.example.test .
bash tools/check-protected-web-container.sh breezze-protected-web
```

For a protected deployment, configure `BREEZZE_STAGING_PASSWORD` through the platform's runtime secret store. The username is `breezze`. Use a randomly generated password of 24 to 72 bytes. The service defaults to port 8080 and expects the platform to terminate HTTPS. Use `/health` for the unauthenticated liveness probe and `/ready` for authenticated preview checks. The service protects the application shell, assets and companion downloads with the same credentials.

Before moving the existing protected Railway service, confirm that the intended preview origin can reach the selected room service with its origin policy and WSS enabled. Check the deployed revision and exercise the authenticated browser on that origin. Keep the existing deployment ID for rollback. The legacy protected preview also hosted a catalog gateway and account endpoints. Those clients and data need their own compatibility acceptance before the existing service is repinned. This image supplies the web shell only. Keep the hosted and commercial playback gates in [issue #25](https://github.com/octobergang17/Breezze/issues/25) open until that evidence exists.
