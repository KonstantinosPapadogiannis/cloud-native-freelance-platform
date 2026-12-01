#!/usr/bin/env python3
"""Crop and resize the demo images listed in seed-assets/manifest.json.

Needs ImageMagick (`convert`). Originals are never modified; results go to
seed-assets/processed/ and are recorded in the manifest. Safe to re-run.
Asset folder: ERGOHUB_ASSETS, default <repo>/seed-assets.
"""
import hashlib
import json
import os
import subprocess
from pathlib import Path

ASSETS = Path(os.environ.get("ERGOHUB_ASSETS") or Path(__file__).resolve().parents[2] / "seed-assets")
AVATAR = 512
HEAD_SHARE = 0.56  # part of the avatar frame taken by the head (hair to chin)
HEADROOM = 0.14    # space above the hair, as a share of the frame

# (top of hair, chin, face centre x) as fractions of the square original, read off a grid overlay.
FACES = {
    "client-01": (0.09, 0.43, 0.49), "client-02": (0.17, 0.50, 0.47),
    "client-03": (0.08, 0.59, 0.50), "client-04": (0.07, 0.59, 0.50),
    "client-05": (0.12, 0.68, 0.50), "client-06": (0.11, 0.56, 0.50),
    "client-07": (0.15, 0.45, 0.49), "client-08": (0.11, 0.46, 0.49),
    "client-09": (0.08, 0.39, 0.50), "client-10": (0.14, 0.41, 0.45),
    "freelancer-01": (0.09, 0.69, 0.51), "freelancer-02": (0.08, 0.50, 0.51),
    "freelancer-03": (0.11, 0.62, 0.51), "freelancer-04": (0.13, 0.41, 0.40),
    "freelancer-05": (0.10, 0.51, 0.49), "freelancer-06": (0.07, 0.52, 0.51),
    "freelancer-07": (0.14, 0.52, 0.50), "freelancer-08": (0.11, 0.52, 0.51),
    "freelancer-09": (0.11, 0.56, 0.50), "freelancer-10": (0.10, 0.57, 0.48),
}
# Exact output boxes; both match the source ratio, so nothing is stretched or cut.
SIZES = {"project-poster": (1600, 900), "portfolio": (1600, 1200), "client-logo": (512, 512)}


def clamp(value, low, high):
    return max(low, min(value, high))


def crop_box(name, side):
    top, chin, centre = FACES[name]
    size = min((chin - top) / HEAD_SHARE, 1.0)
    x = clamp(centre - size / 2, 0, 1 - size)
    y = clamp(top - HEADROOM * size, 0, 1 - size)
    px = round(size * side)
    return px, min(round(x * side), side - px), min(round(y * side), side - px)


def main():
    out_dir = ASSETS / "processed"
    out_dir.mkdir(exist_ok=True)
    manifest_path = ASSETS / "manifest.json"
    manifest = json.loads(manifest_path.read_text())
    for item in manifest:
        source = ASSETS / item["file"]
        target = out_dir / (source.stem + ".jpg")
        width, height = map(int, item["resolution"].split("x"))
        args = ["convert", str(source), "-auto-orient"]
        if item["role"].endswith("avatar"):
            if width != height:
                raise SystemExit(f"{source.name}: avatar source must be square")
            px, x, y = crop_box(source.stem, width)
            out_w, out_h = AVATAR, AVATAR
            args += ["-crop", f"{px}x{px}+{x}+{y}", "+repage"]
            item["crop"] = f"{px}x{px}+{x}+{y}"
        else:
            out_w, out_h = SIZES[item["role"]]
            if abs(width / height - out_w / out_h) > 0.005:
                raise SystemExit(f"{source.name}: unexpected ratio {width}x{height}")
        args += ["-filter", "Lanczos", "-resize", f"{out_w}x{out_h}^", "-gravity", "center",
                 "-extent", f"{out_w}x{out_h}", "-unsharp", "0x0.6+0.5+0.008", "-colorspace", "sRGB",
                 "-strip", "-interlace", "Plane",
                 # Full chroma keeps coloured poster text crisp.
                 "-sampling-factor", "1x1" if item["role"] == "project-poster" else "2x2",
                 "-quality", "90" if item["role"] == "project-poster" else "87", str(target)]
        subprocess.run(args, check=True)
        data = target.read_bytes()
        item["processed"] = {"file": f"processed/{target.name}", "resolution": f"{out_w}x{out_h}",
                             "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n")
    print(f"{len(manifest)} images written to {out_dir}")


if __name__ == "__main__":
    main()
