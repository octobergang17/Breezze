#!/usr/bin/env python3
"""Require real executed test cases in the selected Convx modules."""
from pathlib import Path
import xml.etree.ElementTree as ET

root = Path(__file__).resolve().parents[1] / "upstream" / "convx"
modules = [
    "core/design-system",
    "feature/playback/domain",
    "feature/playback/data",
    "feature/library/domain",
    "feature/search/domain",
]
for module in modules:
    reports = sorted((root / module / "build" / "test-results" / "desktopTest").glob("TEST-*.xml"))
    cases = [case for report in reports for case in ET.parse(report).getroot().iter("testcase")]
    executed = [case for case in cases if case.find("skipped") is None]
    if not executed:
        raise SystemExit(f"{module}: no executed desktop tests")
    if any(case.find("failure") is not None or case.find("error") is not None for case in executed):
        raise SystemExit(f"{module}: test failure")
    if module == "core/design-system" and not any("BreezzePaletteTest" in case.attrib.get("classname", "") for case in executed):
        raise SystemExit("Breezze palette regression tests did not execute")
    print(f"{module}: {len(executed)} executed test cases")
