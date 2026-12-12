"""Audit original source inventory against Breezze's pinned imported snapshots."""
import subprocess
import sys
import xml.etree.ElementTree as ET

BASELINE = "1411cd2d65d9a6e8330819b7ae16863bfe7ee147"
# Unreferenced copies of one artwork development screenshot.
RETIRED_EXAMPLES = {
    "artwork/heatmap effect example.jpg",
    "artwork/heatmap.jpg",
    "artwork/src/main/kotlin/com/convx/artwork/83e78132aa91e1769e343035cccd3685.jpg",
}
RETIRED_EXAMPLE_BLOB = "d539d389ee6d49e16f58edc9332b69d3e76f7e11"
# The Replay fallback contained no audio data in the upstream snapshot.
RETIRED_EMPTY_ASSET = ("app/src/main/res/raw/wrapped_theme.mp3", "e69de29bb2d1d6434b8b29ae775ad8c2e48c5391")
# Unreferenced Android drawable names whose exact assets still exist.
RETIRED_DRAWABLE_ALIASES = {
    "chevron_right_px_legacy": "navigate_next",
    "connect_people": "group",
    "group_filled": "group",
    "insert_photo": "image",
    "library_music_filled": "library_music",
    "music_note_legacy": "library_music",
    "no_volume": "volume_mute",
    "person_dev": "person",
    "refresh_legacy": "sync",
    "repeat_on_legacy": "repeat_legacy",
    "search_legacy": "manage_search",
    "shuffle_on_legacy": "shuffle_legacy",
    "skip_next_legacy": "fast_forward",
}
# These aliases had no source or build references. The canonical files are pinned below.
RETIRED_BRAND_ALIASES = {
    "app_icons/convx_LOGO.svg",
    "assets/banner dark.png",
    "assets/convx-banner.png",
    *(f"app_icons/icon-1024({variant}).png" for variant in (2, 4, 5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 20)),
}
# Retired from the active apps in favor of SIL Open Font License assets.
RETIRED_FONT_ASSETS = {
    f"{directory}/sf_pro_text_{weight}.otf"
    for directory in ("app/src/main/res/font", "core/design-system/src/commonMain/composeResources/font")
    for weight in ("regular", "medium", "semibold", "bold")
} | {
    f"upstream/bit_chord/web/app/src/assets/fonts/sf-pro-display-{weight}.woff2"
    for weight in ("regular", "bold")
} | {
    f"app/src/main/res/font/chillax_{weight}.otf"
    for weight in ("extralight", "light", "regular", "medium", "semibold", "bold")
} | {
    "app/src/main/res/font/google_sans_flex.ttf",
    "core/design-system/src/commonMain/composeResources/font/chillax_semibold.otf",
}

# Retired runtime paths include unapproved playback, their UI and tests, and obsolete Recap sources.
# Source and attribution remain available at BASELINE.
RETIRED_RUNTIME_SOURCES = {
    "app/src/main/kotlin/com/convx/music/ui/screens/settings/JioSettings.kt",
    "app/src/main/kotlin/com/convx/music/ui/screens/wrapped/WrappedAudioService.kt",
    "app/src/main/kotlin/com/convx/music/ui/screens/wrapped/WrappedConstants.kt",
    "app/src/main/kotlin/com/convx/music/utils/tidal/TidalService.kt",
    "app/src/test/java/com/convx/music/utils/tidal/TidalServiceTest.kt",
    "integrations/src/main/kotlin/com/music/jiosaavn/SaavnService.kt",
}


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
    drawable = "app/src/main/res/drawable/"
    retired_drawables = {
        f"{drawable}{alias}.xml": f"{drawable}{canonical}.xml"
        for alias, canonical in RETIRED_DRAWABLE_ALIASES.items()
    }
    reintroduced_fonts = sorted(RETIRED_FONT_ASSETS.intersection(after))
    for path in reintroduced_fonts:
        print(f"RETIRED FONT PRESENT {path}")
    failed = bool(reintroduced_fonts)
    for prefix, expected in (("upstream/convx/", 2523), ("upstream/bit_chord/", 1672)):
        original = {p: v for p, v in before.items() if p.startswith(prefix)}
        if len(original) != expected:
            raise RuntimeError(f"Unexpected snapshot count: {prefix}: {len(original)}")
        missing, modified, retired = [], [], []
        for path, value in sorted(original.items()):
            target = path
            if prefix == "upstream/convx/":
                target = path[len(prefix):]
                if target.startswith(".github/"):
                    target = "upstream/convx-original-github/" + target[len(".github/"):]
            if target not in after:
                is_example = target in RETIRED_EXAMPLES and value[1] == RETIRED_EXAMPLE_BLOB
                is_empty_asset = (target, value[1]) == RETIRED_EMPTY_ASSET
                is_duplicate = after.get(retired_drawables.get(target)) == value
                is_retired_convx_asset = prefix == "upstream/convx/" and (
                    is_example or is_empty_asset or is_duplicate or target in RETIRED_BRAND_ALIASES
                    or target in RETIRED_RUNTIME_SOURCES
                )
                if target in RETIRED_FONT_ASSETS or is_retired_convx_asset:
                    retired.append(target)
                else:
                    missing.append(target)
            elif after[target] != value:
                modified.append(target)
        print(f"{prefix}: {len(original) - len(missing) - len(modified) - len(retired)} unchanged, "
              f"{len(modified)} adapted, {len(retired)} retired, {len(missing)} missing")
        for path in retired:
            kind = "SOURCE" if path in RETIRED_RUNTIME_SOURCES else "ASSET"
            print(f"RETIRED {kind} {path}")
        for path in modified:
            print(f"ADAPTED {path}")
        for path in missing:
            print(f"MISSING {path}")
        failed |= bool(missing)
    for path in sorted(RETIRED_RUNTIME_SOURCES.intersection(after)):
        print(f"RETIRED PROVIDER SOURCE PRESENT {path}")
        failed = True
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
    # The Android launch vector must use the exact original paths with a uniform,
    # centered transform inside the platform splash icon's safe bounds.
    android = "{http://schemas.android.com/apk/res/android}"
    svg = ET.parse("public/brand/breezze-symbol-white.svg").getroot()
    vector = ET.parse("app/src/main/res/drawable/breezze_launch_mark.xml").getroot()
    group = vector.find("group")
    if (group is None or
        [p.get(android + "pathData") for p in vector.iter("path")] !=
        [p.get("d") for p in svg.iter("{http://www.w3.org/2000/svg}path")] or
        any(p.get(android + "fillColor") != "#FFFFFFFF" or p.get(android + "fillType") != "evenOdd"
            for p in vector.iter("path")) or
        any(group.get(android + k) != v for k, v in {
            "scaleX": "0.295", "scaleY": "0.295", "translateX": "111.255", "translateY": "90.4575"
        }.items()) or
        any(vector.get(android + k) != "288" for k in ("viewportWidth", "viewportHeight"))):
        print("ANDROID LAUNCH MARK MISMATCH")
        failed = True
    styles = ET.parse("app/src/main/res/values/styles.xml").getroot()
    starting = styles.find("./style[@name='Theme.Convx.Starting']")
    if (starting is None or
        starting.findtext("./item[@name='windowSplashScreenBackground']") != "#000000" or
        starting.findtext("./item[@name='windowSplashScreenAnimatedIcon']") != "@drawable/breezze_launch_mark"):
        print("ANDROID LAUNCH THEME MISMATCH")
        failed = True
    # Pin the official originals and copies used by product surfaces.
    app_icon_svg = "f03421141c8486a190a93021d6e594d053dce147"
    app_icon_png = "0aac4e14a692a30b9da8d5a701ebe62427fb1168"
    white_symbol_svg = "85f7cac184ce07995a7a9edfb7bbb4274545efdd"
    white_wordmark_png = "caaf770a228e9a4625a31fc911c167e042c09f51"
    brand_preview_png = "5cd7ca9b608d2383f2679586e566b19f3d2e7672"
    required_brand = {
        "public/brand/breezze-app-icon.svg": app_icon_svg,
        "public/brand/breezze-logo-black.svg": "596879b7371902d5d797e2c43098d58bfbdaf3ea",
        "public/brand/breezze-logo-white.svg": "5af598284ff6c0329db32f463fe7d018549bd647",
        "public/brand/breezze-symbol-black.svg": "f0aa05c2f38fbbedb36bd49bcd90eeb94d23da86",
        "public/brand/breezze-symbol-white.svg": white_symbol_svg,
        "public/brand/breezze-app-icon-1024.png": app_icon_png,
        "public/brand/breezze-logo-white.png": white_wordmark_png,
        "public/brand/breezze-logo-black.png": "01bf04b351063ce0b1459a9f9e85945847172a33",
        "public/brand/breezze-brand-preview.png": brand_preview_png,
        "app/src/main/ic_launcher-playstore.png": app_icon_png,
        "clients/kmp/androidHost/src/main/res/mipmap-nodpi/breezze_app_icon.png": app_icon_png,
        "clients/kmp/desktopHost/src/main/resources/breezze-app-icon-1024.png": app_icon_png,
        "clients/kmp/iosHost/Assets.xcassets/AppIcon.appiconset/breezze-app-icon-1024.png": app_icon_png,
        "clients/kmp/iosHost/Assets.xcassets/BreezzeLaunchMark.imageset/breezze-symbol-white.svg": white_symbol_svg,
        "core/design-system/src/commonMain/composeResources/drawable/breezze_logo_white.png": white_wordmark_png,
        "upstream/bit_chord/Banner.png": brand_preview_png,
        "upstream/bit_chord/Logo.png": app_icon_png,
        "upstream/bit_chord/app/src/main/assets/Logo.svg": app_icon_svg,
        "upstream/bit_chord/app/src/main/assets/LogoTransparent.svg": white_symbol_svg,
        "upstream/bit_chord/app/src/main/ic_launcher-playstore.png": app_icon_png,
        "upstream/bit_chord/web/app/public/favicon.svg": app_icon_svg,
        "upstream/bit_chord/web/app/public/breezze-app-icon.png": app_icon_png,
        "upstream/bit_chord/web/app/public/breezze-symbol-white.svg": white_symbol_svg,
        "upstream/bit_chord/web/desktop/build/icon.png": app_icon_png,
    }
    for path, expected in required_brand.items():
        if after.get(path, (None, None))[1] != expected:
            print(f"BRAND ASSET MISMATCH {path}")
            failed = True
    print(f"Checked {len(required_brand)} brand asset hashes")
    return 1 if failed else 0

if __name__ == "__main__":
    sys.exit(main())
