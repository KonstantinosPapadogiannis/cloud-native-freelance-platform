"""Downloads the files listed in models.lock into <target>/<key>. Used by the image build.

Usage:
    python fetch_models.py <models.lock> <target> [--reference]
"""
import sys
import tomllib
from pathlib import Path

from huggingface_hub import hf_hub_download


def main(lock: str, target: str, *flags: str) -> None:
    entries = tomllib.loads(Path(lock).read_text(encoding="utf-8"))
    for key, entry in entries.items():
        if entry.get("reference") and "--reference" not in flags:
            continue
        for name in entry["files"]:
            print(f"{key} {name}", flush=True)
            hf_hub_download(entry.get("repo", key), name, revision=entry["revision"],
                            local_dir=Path(target) / key)


if __name__ == "__main__":
    main(*sys.argv[1:])
