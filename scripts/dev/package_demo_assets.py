#!/usr/bin/env python3
"""Build the demo asset archive that is attached to a GitHub release.

Only what the seed reads goes in: the processed images, the manifest without local paths, and a notice.
The same input always gives the same bytes. After building, put the printed checksum and the release tag
in demo.py.

    python3 scripts/dev/package_demo_assets.py --assets <asset folder> --out <file.zip>
"""
import argparse
import hashlib
import json
import zipfile
from pathlib import Path

# Local bookkeeping of the originals; none of it is needed to seed.
PRIVATE_KEYS = ("original", "crop", "review", "mapping")

NOTICE = """ErgoHub demo assets

Images of the ErgoHub demo marketplace. Every person, business and project shown is fictional.
The portraits and some posters were generated with AI; the remaining posters, the logos and the
portfolio images were drawn with code. No image shows a real person.

Copyright (c) 2025-2026 Konstantinos Papadogiannis and Anastasiia Zervas. All rights reserved.
The ErgoHub Proprietary License of the repository applies: use these files only to run the demo
while assessing the work.
"""


def add(archive, name, content):
    info = zipfile.ZipInfo(name, date_time=(2026, 1, 1, 0, 0, 0))
    info.external_attr = 0o644 << 16
    archive.writestr(info, content)  # stored as is: the images are already compressed


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--assets", type=Path, required=True, help="folder with manifest.json and processed/")
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()

    manifest = json.loads((args.assets / "manifest.json").read_text())
    public = [{k: v for k, v in item.items() if k not in PRIVATE_KEYS} for item in manifest]
    text = json.dumps(public, indent=2, ensure_ascii=False) + "\n"
    if "/home/" in text:
        raise SystemExit("the manifest still holds a local path")

    with zipfile.ZipFile(args.out, "w") as archive:
        add(archive, "manifest.json", text)
        add(archive, "NOTICE.txt", NOTICE)
        for name in sorted(item["processed"]["file"] for item in public):
            add(archive, name, (args.assets / name).read_bytes())

    data = args.out.read_bytes()
    print(f"{args.out}: {len(public)} images, {len(data)} bytes")
    print(f"sha256 {hashlib.sha256(data).hexdigest()}")


if __name__ == "__main__":
    main()
