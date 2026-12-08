# Restricted native Spine runtime

The gateway now supports a reviewed local CommonJS Spine module via the Convx
`searchTracks(query, limit, context)` and
`getTrackStreamUrl(id, quality, context)` contracts. The native QuickJS engine
runs each call in a fresh bounded context with asynchronous Promise execution.
This is a port of the export contract, not the Android QuickJsExecutor binary.

Use the same approved catalog configuration as the HTTP adapter, but set
`protocol` to `convx-spine-local`, `moduleFile` to an operator-installed absolute
path, and `moduleSha256` to the reviewed source's SHA-256 digest. No user-uploaded
or downloaded executable code is admitted. The gateway's approved base URL is
the only network origin/path accessible via the limited GET JSON fetch broker.
No credentials, arbitrary request headers, filesystem or host callbacks are
available inside the JS context. No bytecode, remote installation, arbitrary
Spine index, HLS/DASH or encrypted media is enabled.

QuickJS has CPU, memory, stack, job-count, request-count and response limits,
but is not an OS security boundary. A separate process/container and egress
policy should be reviewed before enabling any module beyond audited local code.
Modules relying on additional browser APIs, authenticated endpoints or
arbitrary fetch targets will not work. The output is passed through the same
exact-ID, rights configuration, format and host validation as the HTTP
adapter. The native runtime is inactive unless explicitly configured.

Tests execute a local fixture module and a controlled HTTP response. These
prove the runtime contract only, not actual commercial catalog access.
Adapted from Convx QuickJsExecutor.kt and ModuleManager.kt (GPL-3.0,
00377fe3b6ff63dfaa8abb385c6035eb137a596f); QuickJS-ng wrapper pinned separately.
