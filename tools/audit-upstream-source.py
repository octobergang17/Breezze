"""Audit original source inventory against Breezze's pinned imported snapshots."""
import argparse
import json
import posixpath
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
from functools import lru_cache
from pathlib import Path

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

# Playback adapters that lack a supported entitlement path, and their dedicated UI and test.
# Source and attribution remain available at BASELINE.
RETIRED_PROVIDER_SOURCES = {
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


def read_blob(sha):
    return subprocess.check_output(["git", "cat-file", "blob", sha])


def pinned_copy(before, after, source, copy):
    return source in before and before[source] == after.get(source) == after.get(copy)


def gradle_projects(root, settings, read_build, entries):
    """Trace literal project dependencies in one build without executing donor code."""
    modules = {}
    for include in re.findall(r'^\s*include\(([^)]*)\)', settings, re.MULTILINE):
        for name in re.findall(r'"(:[\w-]+)"', include):
            modules[name] = posixpath.join(root, name[1:])
    for name, path in re.findall(
        r'^\s*project\("(:[\w-]+)"\)\.projectDir\s*=\s*file\("([^"]+)"\)', settings, re.MULTILINE
    ):
        if name in modules:
            modules[name] = posixpath.normpath(posixpath.join(root, path))

    projects = {}
    for name, directory in sorted(modules.items()):
        build = read_build(directory + "/build.gradle.kts")
        dependencies = re.findall(
            r'^\s*(?:api|implementation|runtimeOnly)\(project\("(:[\w-]+)"\)\)',
            build, re.MULTILINE,
        )
        projects[name] = {
            "directory": directory,
            "dependencies": sorted(set(dependencies)),
            "reachable_from": [],
        }
    for entry in entries:
        pending = [entry]
        while pending:
            name = pending.pop()
            if name not in projects or entry in projects[name]["reachable_from"]:
                continue
            projects[name]["reachable_from"].append(entry)
            pending.extend(projects[name]["dependencies"])
    return projects


def native_inventory(after):
    @lru_cache(maxsize=None)
    def read_build(path):
        return read_blob(after[path][1]).decode("utf-8") if path in after else ""

    builds = {}
    for root, entries in (("", [":app"]), ("clients/kmp", [":androidHost", ":desktopHost", ":shared"])):
        settings = posixpath.join(root, "settings.gradle.kts")
        builds[settings] = gradle_projects(root, read_build(settings), read_build, entries)
    reachable = {
        project["directory"] for build in builds.values()
        for project in build.values() if project["reachable_from"]
    }
    candidates = sorted(
        path for path in after if path.endswith("/build.gradle.kts")
        and posixpath.dirname(path) not in reachable
        and posixpath.dirname(path) + "/settings.gradle.kts" not in after
    )
    return {"builds": builds, "no_host_path": candidates}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--inventory-json", type=Path, help="Write file provenance and Gradle paths for HEAD")
    args = parser.parse_args()
    head = subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip()
    before, after = blobs(BASELINE), blobs(head)
    inventory = {}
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
        changes = {"adapted": [], "missing": [], "retired": []}
        for path, value in sorted(original.items()):
            target = path
            if prefix == "upstream/convx/":
                target = path[len(prefix):]
                if target.startswith(".github/"):
                    target = "upstream/convx-original-github/" + target[len(".github/"):]
            status = "unchanged"
            if target not in after:
                is_example = target in RETIRED_EXAMPLES and value[1] == RETIRED_EXAMPLE_BLOB
                is_empty_asset = (target, value[1]) == RETIRED_EMPTY_ASSET
                is_duplicate = after.get(retired_drawables.get(target)) == value
                is_retired_convx_asset = prefix == "upstream/convx/" and (
                    is_example or is_empty_asset or is_duplicate or target in RETIRED_BRAND_ALIASES
                    or target in RETIRED_PROVIDER_SOURCES
                )
                if target in RETIRED_FONT_ASSETS or is_retired_convx_asset:
                    status = "retired"
                else:
                    status = "missing"
            elif after[target] != value:
                status = "adapted"
                if posixpath.basename(target) in ("LICENSE", "LICENSE.txt", "OFL-Vazirmatn.txt"):
                    print(f"UPSTREAM LICENSE MISMATCH {target}")
                    failed = True
                if target == "NOTICE" and read_blob(value[1]) not in read_blob(after[target][1]):
                    print("UPSTREAM NOTICE MISSING")
                    failed = True
            if status in changes:
                changes[status].append(target)
            inventory[path] = {
                "original_blob": value[1],
                "target": target,
                "target_blob": after[target][1] if target in after else None,
                "status": status,
            }
        modified, missing, retired = changes["adapted"], changes["missing"], changes["retired"]
        print(f"{prefix}: {len(original) - len(missing) - len(modified) - len(retired)} unchanged, "
              f"{len(modified)} adapted, {len(retired)} retired, {len(missing)} missing")
        for path in retired:
            kind = "SOURCE" if path in RETIRED_PROVIDER_SOURCES else "ASSET"
            print(f"RETIRED {kind} {path}")
        for path in modified:
            print(f"ADAPTED {path}")
        for path in missing:
            print(f"MISSING {path}")
        failed |= bool(missing)
    for path in sorted(RETIRED_PROVIDER_SOURCES.intersection(after)):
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
        inventory[original]["model_copy"] = active
        if not pinned_copy(before, after, original, active):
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

    def xml(path):
        return ET.fromstring(read_blob(after[path][1]))

    svg = xml("public/brand/breezze-symbol-white.svg")
    vector = xml("app/src/main/res/drawable/breezze_launch_mark.xml")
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
    styles = xml("app/src/main/res/values/styles.xml")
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
    if args.inventory_json:
        native = native_inventory(after)
        for path in native["no_host_path"]:
            print(f"NO STATIC GRADLE HOST PATH {path}")
        report = {"baseline": BASELINE, "head": head, "files": inventory, "gradle": native}
        args.inventory_json.write_text(json.dumps(report, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
