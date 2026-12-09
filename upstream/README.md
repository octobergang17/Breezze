# Breezze upstream source integration

This directory contains the complete tracked source trees of two
GPL-3.0 upstream projects, at fixed revisions:

| Snapshot | Upstream | Commit | Git tree | Tracked files |
| --- | --- | --- | --- | ---: |
| `bit_chord/` | https://github.com/kushagrasinghx/BitChord | `06b658585891248bb7dafa117000b22540a96673` | `abb4fabaff5a465802332ac70e4cb1627d5c7105` | 1672 |
| `convx/` | https://github.com/cosmictaserdev-creator/Convx | `00377fe3b6ff63dfaa8abb385c6035eb137a596f` | `dc50737bfa37e9688eafb0598ed53b3d7c2570cf` | 2523 |

The import workflow copies each tracked tree, including its license, notices,
build files, tests, assets, platform-specific code and nested directories,
without executing its source or replacing Breezze's root application.
The workflow checks the exact Git tree hashes before committing.

These are source snapshots, not Git submodules. Upstream Git history and
untracked files are not part of a tracked tree. Preserve all upstream and
third-party license notices. Any Git LFS pointer, if present, remains the
original tracked pointer, not a downloaded LFS payload.

## Runtime integration boundary

Breezze's own application, authentication, visual identity, library, gateway,
and release pipeline remain authoritative. The snapshots are not included in
the production Docker build context and their nested workflows are not active.
Importing a source tree does not itself activate providers or create a
working application integration.

Use BitChord's provider registry and source capabilities and Convx's media
service, playback lifecycle and UI components as implementation references
for the active Breezze engine. Port or bridge compatible code with tests.
Use only provider access for which Breezze is authorized; no upstream
credentials, application impersonation, or access-control bypasses.
GPL software distribution obligations are separate from recording rights.

Preserve all tracked files and document any audited changes for provenance. Implement Breezze-specific
changes in its active source directories. Validate the release path, real
provider access, physical devices, and notices before deploying.

## Security maintenance after import

The exact original snapshot trees are preserved in import commit `54a04d0df31f6a04338919952e48d8a001fbee85`. Subsequent commits retain the complete project file inventory but modify Convx's two Rust dependency lockfiles and the vendored librespot-core manifest pair to replace legacy `hyper-proxy2` with `hyper-http-proxy` 1.2.0. Dependency resolution is checked against minimum patched versions; source/native compilation and release acceptance remain separate. The original tree hashes apply to the original import commit, not to the patched Convx tree. No upstream provider has been newly activated by this remediation.

## Active direct-source UI integration

BitChord's canonical `web/app/src/components/LiquidSwitch.tsx` is imported directly by Breezze's `src/App.tsx` for five profile preferences (crossfade, ambient effects, reduced motion, history, activity). The original file is not copied or rewritten. A scoped compatibility style in `src/styles.css` supplies the original component's utility-class layout and Breezze's monochrome colors; its drag and pulse logic is upstream code. The Docker build allowlists this file only. Profile persistence and side effects remain Breezze-owned. Browser and Docker build verification are required before release. No new provider is enabled.

Convx's `listen-together-server/src/guard.ts` and `protocol.ts` already have byte-identical counterparts in the active service; the other three service source files are adapted. Deployment remains a separate acceptance gate.
