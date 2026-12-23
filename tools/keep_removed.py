"""Keep a list of every photo that is no longer on the site: content/removed.json ("Removed photos").

    python tools/keep_removed.py             # after sort_inbox.py; the GitHub Action runs it
    python tools/keep_removed.py --history   # once: also look up, in git history, which page each one was on

Nothing Karen takes off is ever deleted (Max, 23 Dec 2026). A photo file that is not on the site, not waiting in
content/inbox.json and not listed yet is added here, whichever editor it was removed in. She can put it back from
the photo app. Photos that are back on the site or in the inbox leave the list.
"""
import json
import subprocess
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FOLDERS = ("facebook", "work", "uploads")
EXTS = {".jpg", ".jpeg", ".png", ".webp"}


def read_json(name, default):
    p = ROOT / "content" / name
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else default


def write_json(name, data, indent=2):
    (ROOT / "content" / name).write_text(json.dumps(data, indent=indent, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")


def slug(s):
    return "-".join("".join(c if c.isalnum() else " " for c in s.lower().replace("&", "and")).split())


def pages_from_history(cats):
    """image -> (the last page it was on, the day it came off), from every saved version of murals.json."""
    git = lambda *a: subprocess.run(["git", "-C", str(ROOT), *a], capture_output=True).stdout.decode("utf-8")
    was, prev = {}, {}
    for line in git("log", "--reverse", "--format=%h %cs", "--", "content/murals.json").split("\n"):
        if not line:
            continue
        rev, day = line.split()
        try:
            now = {m["image"]: m.get("category", "") for m in json.loads(git("show", f"{rev}:content/murals.json"))["murals"]}
        except (ValueError, KeyError):
            continue
        for img, cat in prev.items():
            if img not in now:
                was[img] = (cat if cat in cats else "", day)
        prev = now
    return was


def main():
    cats = read_json("site.json", {}).get("categories", [])
    by_slug = {slug(c): c for c in cats}
    murals = read_json("murals.json", {"murals": []})["murals"]
    inbox = read_json("inbox.json", {"posts": []})
    removed = read_json("removed.json", {"photos": []})["photos"]
    posts = inbox.get("posts", [])
    in_use = {m.get("image") for m in murals} | {p for post in posts for p in post.get("photos") or []}
    in_use |= {read_json("site.json", {}).get("photoOfKaren")}
    files = sorted(p.relative_to(ROOT).as_posix() for d in FOLDERS if (ROOT / "images" / d).exists()
                   for p in (ROOT / "images" / d).rglob("*") if p.suffix.lower() in EXTS)
    have = set(files)

    keep = [r for r in removed if r["image"] in have and r["image"] not in in_use]
    listed = {r["image"] for r in keep}
    history = pages_from_history(cats) if "--history" in sys.argv else {}
    new = []
    for f in files:
        if f in in_use or f in listed:
            continue
        folder = f.split("/")[2] if f.startswith("images/work/") else ""
        cat, day = history.get(f, (by_slug.get(folder, ""), date.today().isoformat()))
        on_site = f in history or f.startswith("images/work/")
        new.append({"image": f, "category": cat, "from": "site" if on_site else "new", "at": day})
    new.sort(key=lambda r: r["at"], reverse=True)

    # A photo she took out of a waiting post is listed here now, so the post forgets it.
    changed = False
    for post in posts:
        left = [p for p in post.get("downloaded") or [] if p in (post.get("photos") or [])]
        if left != (post.get("downloaded") or []):
            post["downloaded"], changed = left, True
    if changed:
        write_json("inbox.json", inbox, indent=1)
    if new or len(keep) != len(removed) or not (ROOT / "content/removed.json").exists():
        write_json("removed.json", {"photos": new + keep})
    print(f"{len(new)} photos added to Removed photos, {len(removed) - len(keep)} taken off that list, {len(new) + len(keep)} in all")


if __name__ == "__main__":
    main()
