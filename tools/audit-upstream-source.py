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
    # Pin owner-supplied brand assets, not upstream logo geometry.
    required_brand = {
        "public/brand/breezze-app-icon.svg": "f03421141c8486a190a93021d6e594d053dce147",
        "public/brand/breezze-logo-black.svg": "596879b7371902d5d797e2c43098d58bfbdaf3ea",
        "public/brand/breezze-logo-white.svg": "5af598284ff6c0329db32f463fe7d018549bd647",
        "public/brand/breezze-symbol-black.svg": "f0aa05c2f38fbbedb36bd49bcd90eeb94d23da86",
        "public/brand/breezze-symbol-white.svg": "85f7cac184ce07995a7a9edfb7bbb4274545efdd",
        "app_icons/convx_LOGO.svg": "f03421141c8486a190a93021d6e594d053dce147",
        "upstream/bit_chord/app/src/main/assets/Logo.svg": "f03421141c8486a190a93021d6e594d053dce147",
        "upstream/bit_chord/app/src/main/assets/LogoTransparent.svg": "85f7cac184ce07995a7a9edfb7bbb4274545efdd",
        "upstream/bit_chord/web/app/public/favicon.svg": "f03421141c8486a190a93021d6e594d053dce147",

        "public/brand/breezze-app-icon-1024.png": "0aac4e14a692a30b9da8d5a701ebe62427fb1168",
        "public/brand/breezze-logo-white.png": "caaf770a228e9a4625a31fc911c167e042c09f51",
        "public/brand/breezze-logo-black.png": "01bf04b351063ce0b1459a9f9e85945847172a33",
        "public/brand/breezze-brand-preview.png": "5cd7ca9b608d2383f2679586e566b19f3d2e7672",
    }
    required_brand["app_icons/icon-1024(10).png"] = "0aac4e14a692a30b9da8d5a701ebe62427fb1168"
    required_brand["app_icons/icon-1024(11).png"] = "0aac4e14a692a30b9da8d5a701ebe62427fb1168"
    required_brand["app_icons/icon-1024(12).png"] = "0aac4e14a692a30b9da8d5a701ebe62427fb1168"
    required_brand["app_icons/icon-1024(13).png"] = "0aac4e14a692a30b9da8d5a701ebe62427fb1168"
    required_brand["app_icons/icon-1024(14).png"] = "0aac4e14a692a30b9da8d5a701ebe62427fb1168"
    required_brand["app_icons/icon-1024(15).png"] = "0aac4e14a692a30b9da8d5a701ebe62427fb1168"
    required_brand["app_icons/icon-1024(2).png"] = "0aac4e14a692a30b9da8d5a701ebe62427fb1168"
    required_brand["app_icons/icon-1024(20).png"] = "0aac4e14a692a30b9da8d5a701ebe62427fb1168"
    required_brand["app_icons/icon-1024(4).png"] = "0aac4e14a692a30b9da8d5a701ebe62427fb1168"
    required_brand["app_icons/icon-1024(5).png"] = "0aac4e14a692a30b9da8d5a701ebe62427fb1168"
    required_brand["app_icons/icon-1024(7).png"] = "0aac4e14a692a30b9da8d5a701ebe62427fb1168"
    required_brand["app_icons/icon-1024(8).png"] = "0aac4e14a692a30b9da8d5a701ebe62427fb1168"
    required_brand["app_icons/icon-1024(9).png"] = "0aac4e14a692a30b9da8d5a701ebe62427fb1168"
    required_brand["assets/banner dark.png"] = "5cd7ca9b608d2383f2679586e566b19f3d2e7672"
    required_brand["assets/convx-banner.png"] = "5cd7ca9b608d2383f2679586e566b19f3d2e7672"
    required_brand["upstream/bit_chord/Banner.png"] = "5cd7ca9b608d2383f2679586e566b19f3d2e7672"
    required_brand["upstream/bit_chord/Logo.png"] = "0aac4e14a692a30b9da8d5a701ebe62427fb1168"
    required_brand["upstream/bit_chord/app/src/main/ic_launcher-playstore.png"] = "0aac4e14a692a30b9da8d5a701ebe62427fb1168"
    required_brand["clients/kmp/iosHost/Assets.xcassets/AppIcon.appiconset/breezze-app-icon-1024.png"] = "0aac4e14a692a30b9da8d5a701ebe62427fb1168"
    required_brand["clients/kmp/desktopHost/src/main/resources/breezze-app-icon-1024.png"] = "0aac4e14a692a30b9da8d5a701ebe62427fb1168"
    for path, expected in required_brand.items():
        if after.get(path, (None, None))[1] != expected:
            print(f"BRAND ASSET MISMATCH {path}")
            failed = True
    return 1 if failed else 0

if __name__ == "__main__":
    sys.exit(main())
