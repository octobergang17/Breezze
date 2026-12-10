"""Audit original source inventory against Breezze's pinned imported snapshots."""
import subprocess
import sys

BASELINE = "1411cd2d65d9a6e8330819b7ae16863bfe7ee147"

def blobs(ref):
    result = {}
    data = subprocess.check_output(["git", "ls-tree", "-r", "-z", ref])
    for row in data.split(b"\0"):
        if not row:
            continue
        meta, path = row.split(b"\t", 1)
        mode, kind, sha = meta.decode("ascii").split()
        if kind == "blob":
            result[path.decode("utf-8", "surrogateescape")] = (mode, sha)
    return result

def main():
    before, after = blobs(BASELINE), blobs("HEAD")
    failed = False
    for prefix, expected in (("upstream/convx/", 2523), ("upstream/bit_chord/", 1672)):
        original = {p: v for p, v in before.items() if p.startswith(prefix)}
        if len(original) != expected:
            raise RuntimeError(f"Unexpected snapshot count: {prefix}: {len(original)}")
        missing, modified = [], []
        for path, value in sorted(original.items()):
            target = path
            if prefix == "upstream/convx/":
                target = path[len(prefix):]
                if target.startswith(".github/"):
                    target = "upstream/convx-original-github/" + target[len(".github/"):]
            if target not in after:
                missing.append(target)
            elif after[target] != value:
                modified.append(target)
        print(f"{prefix}: {len(original) - len(missing) - len(modified)} unchanged, "
              f"{len(modified)} adapted, {len(missing)} missing")
        for path in modified:
            print(f"ADAPTED {path}")
        for path in missing:
            print(f"MISSING {path}")
        failed |= bool(missing)
    # The original BitChord models must remain byte-identical at the active source paths.
    pairs = [
        ("upstream/bit_chord/shared/src/jvmSharedMain/kotlin/com/music/bitchord/data/settings/PlayerEnums.kt",
         "feature/playback/domain/src/commonMain/kotlin/com/music/bitchord/data/settings/PlayerEnums.kt"),
        ("upstream/bit_chord/shared/src/commonMain/kotlin/com/music/bitchord/data/settings/TrackAnalysisState.kt",
         "app/src/main/kotlin/com/music/bitchord/data/settings/TrackAnalysisState.kt"),
        ("upstream/bit_chord/shared/src/jvmSharedMain/kotlin/com/music/bitchord/data/settings/LibraryEnums.kt",
         "app/src/main/kotlin/com/music/bitchord/data/settings/LibraryEnums.kt"),
        ("upstream/bit_chord/shared/src/commonMain/kotlin/com/music/bitchord/data/settings/AutomixPerformanceMode.kt",
         "feature/playback/domain/src/commonMain/kotlin/com/music/bitchord/data/settings/AutomixPerformanceMode.kt"),
    ]
    for original, active in pairs:
        if original not in after or active not in after or after[original][1] != after[active][1]:
            print(f"LINKAGE MISMATCH {active}")
            failed = True
    for legacy in ("package.json", "src/main.tsx", "src/App.tsx", "capacitor.config.ts", "src-tauri/tauri.conf.json"):
        if legacy in after:
            print(f"LEGACY ROOT FILE {legacy}")
            failed = True
    if any(p.startswith("services/ytmusicapi_gateway/") for p in after):
        print("LEGACY ROOT GATEWAY PRESENT")
        failed = True
    return 1 if failed else 0

if __name__ == "__main__":
    sys.exit(main())
