# Original integration archive – read-only source audit

Date: 2026-11-29  
Repository root: `breezze-ytmusicapi-integration.zip` (59,330 bytes)

The original archive's ZIP central directory was inspected by decoding its
binary blob directly from GitHub. It contains **32 entries**, rooted in
`breezze-foundation/`, with approximately 162 KB of expanded source.

Key findings:
- `src/main.ts` – an older ~35 KB **vanilla TypeScript** application (not Flutter)
  with navigation, real track cards, YouTube IFrame playback, player and
  song/video counterpart switching logic.
- `src/style.css` – older ~17 KB stylesheet, with a purple and non-OLED palette
  that conflicts with current Breezze design decisions.
- `src/sources/ytmusicapi.ts` – prior adapter to the Python bridge.
- `src/sources/radio-browser.ts` and `src/sources/youtube.ts` – obsolete,
  explicitly **not copied** into the new single-source architecture.
- `server/ytmusic_bridge.py`, `server/tests/test_ytmusic_bridge.py` – older
  Python bridge and test suite. The current `services/ytmusicapi_gateway`
  replaces this architecture with explicit playability descriptors.
- `database/metadata-only.sql` – older schema with discontinued providers;
  never run without a manual migration plan.
- `LICENSE` – MIT, copyright Breezze contributors 2026 (now restored as root LICENSE).
- No official Breezze logo/icon **image or SVG asset** is present in the archive.

The prior IFrame counterpart-switch behavior is a useful engineering reference
for a new independent React component, subject to playback policies.

**Original archive is preserved but not loaded by the build.** It must not be
mistaken for the active project tree, and none of its unsupported music-source
architecture is imported by the new application.

Verification evidence:
- ZIP manifest included `.github/workflows/ci.yml`, `README.md`,
  `src/core/`, `src/sources/`, `src/store/`, `src/main.ts`,
  `src/style.css`, `server/`, `tests/` and `docs/`.
- See `docs/architecture/ADR-001-web-core.md` for the current decision.

## Follow-up: separately supplied historical full-repo archive

The earlier 59 KB `breezze-ytmusicapi-integration.zip` in GitHub and the new
user-uploaded 6.2 MB `Breezze-main.zip` are **two different archives**.
The second contains 809 entries, including original Breezze SVG identity files.
Only approved graphics were selectively ported into the modern React UI;
see [the brand asset provenance document](../design/BRAND_ASSET_PROVENANCE.md).
Old Flutter files, backend code and third-party music providers were not copied.
