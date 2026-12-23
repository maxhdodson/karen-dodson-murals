"""Make lighter web copies of every photo, so phones load fast and nothing looks soft.

    python tools/make_web_images.py

For each photo under images/ (work, uploads, facebook...) it writes copies with a
1200 px and a 2000 px long edge to images/web/<same path>-1200.jpg / -2000.jpg
(high JPEG quality, full colour detail), and lists them in content/images.json.
The site uses that list for srcset: phones take the 1200 copy, laptops the 2000,
big screens and the full-screen viewer can still take the original.

Originals are never changed. Copies already made are skipped; copies whose
original is gone are removed. Needs Pillow (pip install pillow).
The GitHub Action runs this too, after Karen uploads a photo or the Facebook sync adds one.
"""
import json
from pathlib import Path

from PIL import Image, ImageFilter, ImageOps

ROOT = Path(__file__).resolve().parent.parent
IMAGES = ROOT / "images"
WEB = IMAGES / "web"
MANIFEST = ROOT / "content/images.json"
SIZES = (1200, 2000)          # long edge, in pixels
QUALITY = 88                  # high: no visible blockiness
SKIP_DIRS = {"web", "placeholders"}
EXTS = {".jpg", ".jpeg", ".png", ".webp"}


def originals():
    # Photos she said no to before are only looked at in the photo app: no copies until she puts one back.
    listed = ROOT / "content/removed.json"
    before = {r["image"] for r in json.loads(listed.read_text(encoding="utf-8"))["photos"] if r.get("from") == "before"} if listed.exists() else set()
    for p in sorted(IMAGES.rglob("*")):
        rel = p.relative_to(IMAGES)
        if posix(p) in before:
            continue
        if p.is_file() and p.suffix.lower() in EXTS and rel.parts[0] not in SKIP_DIRS:
            yield p


def web_path(orig: Path, size: int) -> Path:
    rel = orig.relative_to(IMAGES).with_suffix("")
    return WEB / f"{rel.as_posix()}-{size}.jpg"


def posix(p: Path) -> str:
    return p.relative_to(ROOT).as_posix()


def make_copy(im: Image.Image, size: int, out: Path, icc):
    w, h = im.size
    scale = size / max(w, h)
    small = im.resize((round(w * scale), round(h * scale)), Image.LANCZOS)
    # A very light sharpen puts back the crispness lost in shrinking (no halos at this strength).
    small = small.filter(ImageFilter.UnsharpMask(radius=0.6, percent=40, threshold=2))
    out.parent.mkdir(parents=True, exist_ok=True)
    kw = dict(quality=QUALITY, subsampling=0, optimize=True, progressive=True)
    if icc:
        kw["icc_profile"] = icc
    small.save(out, "JPEG", **kw)
    return small.size


def main():
    old = json.loads(MANIFEST.read_text(encoding="utf-8")) if MANIFEST.exists() else {}
    manifest, made = {}, 0
    for orig in originals():
        key = posix(orig)
        entry = old.get(key)
        if entry and all((ROOT / f).exists() for f, _ in entry["web"]) and entry.get("bytes") == orig.stat().st_size:
            manifest[key] = entry
            continue
        with Image.open(orig) as raw:
            icc = raw.info.get("icc_profile")
            im = ImageOps.exif_transpose(raw)
            if im.mode not in ("RGB", "L"):
                bg = Image.new("RGB", im.size, "white")
                bg.paste(im, mask=im.convert("RGBA").split()[-1])
                im = bg
            im = im.convert("RGB")
            w, h = im.size
            web = []
            for size in SIZES:
                # only when it's really smaller than the original: a photo of 2000 px or less
                # (all Instagram photos, which are capped at 2000) gets no 2000 copy
                if size < max(w, h) * 0.9:
                    out = web_path(orig, size)
                    cw, _ = make_copy(im, size, out, icc)
                    web.append([posix(out), cw])
                    made += 1
        manifest[key] = {"w": w, "h": h, "bytes": orig.stat().st_size, "web": web}

    keep = {f for e in manifest.values() for f, _ in e["web"]}
    removed = 0
    if WEB.exists():
        for f in WEB.rglob("*.jpg"):
            if posix(f) not in keep:
                f.unlink()
                removed += 1
    MANIFEST.write_text(json.dumps(manifest, indent=1) + "\n", encoding="utf-8", newline="\n")
    print(f"{len(manifest)} photos, {made} new web copies, {removed} old copies removed")


if __name__ == "__main__":
    main()
