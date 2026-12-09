#!/usr/bin/env python3
"""Prepare an isolated Breezze Android candidate from the actual upstream trees.

No provider calls, secrets, builds or publishing are performed here. Keep the
canonical snapshots intact and make every branding/compatibility edit explicit.
"""
import argparse
import re
import shutil
from pathlib import Path
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
CONVX = ROOT / "upstream/convx"
BITCHORD = ROOT / "upstream/bit_chord"
APP = Path("app/src/main")
PKG = APP / "kotlin/com/convx/music"
TOKENS = Path("core/design-system/src/commonMain/kotlin/com/convx/music")

def replace_once(path, old, new):
    text = path.read_text(encoding="utf-8")
    if text.count(old) != 1:
        raise ValueError(f"Source contract changed: {path}: {old!r}")
    path.write_text(text.replace(old, new, 1), encoding="utf-8")

def vector(paths, inset=0):
    size = 363
    scale = (size - 2 * inset) / size
    def transform(match):
        x, y = map(float, match.groups())
        return f"{(x + 70.5) * scale + inset:.3f},{y * scale + inset:.3f}"
    data = []
    for path in paths:
        raw = path.attrib["d"]
        if re.search(r"[^MLZ0-9, .-]", raw):
            raise ValueError("Brand SVG no longer has simple absolute line paths")
        d = re.sub(r"(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)", transform, raw)
        data.append(f'    <path android:fillColor="#FFFFFF" android:fillType="evenOdd" android:pathData="{d}"/>')
    return ('<vector xmlns:android="http://schemas.android.com/apk/res/android" '
            'android:width="108dp" android:height="108dp" android:viewportWidth="363" android:viewportHeight="363">\n'
            + "\n".join(data) + "\n</vector>\n")

def prepare(target):
    target = target.resolve()
    if target.exists() or target == ROOT or ROOT in target.parents:
        raise ValueError("Use a new staging directory outside the repository")
    shutil.copytree(CONVX, target, ignore=shutil.ignore_patterns(".git", ".gradle", "build", "local.properties", "*.keystore"))
    replace_once(target / "app/build.gradle.kts", 'applicationId = "com.convx.music"', 'applicationId = "com.breezze.app"')
    for variant, old, new in (("main", "Convx", "Breezze"), ("debug", "Convx Debug", "Breezze Debug")):
        replace_once(target / f"app/src/{variant}/res/values/app_name.xml", f">{old}</string>", f">{new}</string>")
    tokens = target / TOKENS / "designsystem/ConvxDesignTokens.kt"
    replace_once(tokens, "val AccentRed = Color(0xFFFA2D48)", "val AccentRed = Color(0xFFFFFFFF)")
    replace_once(tokens, "val Background = Color(0xFF121212)", "val Background = Color(0xFF000000)")
    colors = target / TOKENS / "ui/ios/foundation/IosColors.kt"
    replace_once(colors, "import androidx.compose.ui.graphics.Color\n", "import androidx.compose.ui.graphics.Color\nimport androidx.compose.ui.graphics.luminance\n")
    replace_once(colors, "val onAccent: Color get() = Color.White", "val onAccent: Color get() = if (accent.luminance() > 0.179f) Color.Black else Color.White")
    # OLED is the initial setting, not a broken/dead appearance switch. All
    # existing Convx appearance routes remain available.
    root = target / PKG / "AppRootContent.kt"
    replace_once(root, "rememberEnumPreference(DarkModeKey, defaultValue = DarkMode.AUTO)", "rememberEnumPreference(DarkModeKey, defaultValue = DarkMode.ON)")
    replace_once(root, "rememberPreference(PureBlackKey, defaultValue = false)", "rememberPreference(PureBlackKey, defaultValue = true)")
    settings = target / PKG / "ui/screens/settings"
    replace_once(settings / "ThemeScreen.kt", "rememberEnumPreference(DarkModeKey, DarkMode.AUTO)", "rememberEnumPreference(DarkModeKey, DarkMode.ON)")
    for screen in ("ThemeScreen.kt", "AppearanceAdvancedSettings.kt"):
        replace_once(settings / screen, "rememberPreference(PureBlackKey, defaultValue = false)", "rememberPreference(PureBlackKey, defaultValue = true)")
    vm = target / PKG / "viewmodels/ThemeViewModel.kt"
    replace_once(vm, "MutableStateFlow(DarkMode.AUTO)", "MutableStateFlow(DarkMode.ON)")
    replace_once(vm, "private val _pureBlack = MutableStateFlow(false)", "private val _pureBlack = MutableStateFlow(true)")
    res = target / APP / "res"
    paths = ET.parse(ROOT / "public/brand/breezze-symbol-white.svg").getroot().findall("{http://www.w3.org/2000/svg}path")
    if not paths:
        raise ValueError("Missing canonical Breezze mark paths")
    (res / "drawable/convx_logo.xml").write_text(vector(paths), encoding="utf-8")
    (res / "drawable/breezze_launcher_mark.xml").write_text(vector(paths, inset=75), encoding="utf-8")
    # API 26+ is the upstream minimum. Keep launcher aliases and selectable
    # backgrounds, replacing only the upstream foreground and monochrome marks.
    for icon in (res / "mipmap-anydpi-v26").glob("ic_launcher*.xml"):
        raw = icon.read_text(encoding="utf-8")
        raw, count = re.subn(r'(<(?:foreground|monochrome)\s+android:drawable=")[^"]+(")', r'\g<1>@drawable/breezze_launcher_mark\2', raw)
        if count < 1:
            raise ValueError(f"Unrecognized adaptive icon {icon}")
        icon.write_text(raw, encoding="utf-8")
    replace_once(res / "values/styles.xml", '<item name="android:windowBackground">#ffffff</item>', '<item name="android:windowBackground">#000000</item>')
    replace_once(res / "values/styles.xml", '@drawable/splash_blank', '@drawable/breezze_launcher_mark')
    # Direct BitChord source transfer, not a new recreation. The exact original
    # shared data model becomes the Android player's settings/state vocabulary.
    source = BITCHORD / "shared/src/commonMain/kotlin/com/music/bitchord/data/settings/TrackAnalysisState.kt"
    dest = target / APP / "kotlin/com/music/bitchord/data/settings/TrackAnalysisState.kt"
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists():
        raise ValueError("BitChord source already exists in Convx target")
    shutil.copyfile(source, dest)
    assert dest.read_bytes() == source.read_bytes()
    # Enum declaration order differs upstream. Reject obvious ordinal-based
    # consumers rather than silently changing persisted numeric meanings.
    for file in (target / APP / "kotlin").rglob("*.kt"):
        if file == dest:
            continue
        raw = file.read_text(encoding="utf-8")
        if "TrackAnalysisState" in raw and re.search(r"\.ordinal\b|TrackAnalysisState\.(?:entries|values\(\))\s*\[", raw):
            raise ValueError(f"Review enum ordinal compatibility: {file}")
    for name in ("TrackAnalysisState", "SmartAnalysis"):
        file = target / PKG / "data/settings" / f"{name}.kt"
        if f"{'enum' if name == 'TrackAnalysisState' else 'data'} class {name}" not in file.read_text(encoding="utf-8"):
            raise ValueError(f"Expected original declaration missing: {file}")
        file.write_text(f"package com.convx.music.data.settings\n\n// Original BitChord shared model, GPL-3.0; retained verbatim in its own package.\ntypealias {name} = com.music.bitchord.data.settings.{name}\n", encoding="utf-8")
    # Keep upstream GPL notices and the canonical BitChord license in the build tree.
    shutil.copyfile(BITCHORD / "LICENSE", target / "BITCHORD-LICENSE")
    print(f"Prepared Convx native source with Breezze branding and original BitChord settings model: {target}")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("target", type=Path)
    prepare(parser.parse_args().target)
