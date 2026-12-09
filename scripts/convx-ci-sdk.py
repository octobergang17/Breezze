#!/usr/bin/env python3
"""CI-only compatibility check: do not change the release SDK in Git."""
from pathlib import Path
import argparse
import re

parser = argparse.ArgumentParser()
parser.add_argument("--sdk", type=int, choices=(36, 37), required=True)
args = parser.parse_args()
root = Path(__file__).resolve().parents[1] / "upstream" / "convx"
pattern = re.compile(r"(?m)^(\s*compileSdk\s*=\s*)37\b")
changed = 0
for path in sorted(root.rglob("build.gradle.kts")):
    if any(part in {"build", ".gradle"} for part in path.relative_to(root).parts):
        continue
    original = path.read_text(encoding="utf-8")
    patched, count = pattern.subn(lambda m: m.group(1) + str(args.sdk), original)
    if count and args.sdk != 37:
        path.write_text(patched, encoding="utf-8")
        changed += count
        print(f"Compatibility SDK {args.sdk}: {path.relative_to(root)}")
if args.sdk == 36 and changed == 0:
    raise SystemExit("No API 37 declarations found; compatibility check needs review")
print(f"Compile SDK {args.sdk}; {changed} declarations changed in disposable checkout")
