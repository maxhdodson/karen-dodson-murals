"""Move the Facebook photos Karen has sorted from content/inbox.json into the gallery.

    python tools/sort_inbox.py

In the editor's "New from Facebook" list, for each photo:
  - a category picked AND "Show on site" on  -> added to the top of content/murals.json
                                                (and made the category's cover if she ticked Cover)
  - "Don't add"                               -> removed, and its photo file deleted
  - anything else ("To sort", or Show off)    -> stays in the list for later
The GitHub Action runs this after every save and each morning.
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DONT_ADD = "Don't add"


def read_json(p, default):
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else default


def write_json(p, data):
    p.write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")


def main():
    inbox_path, murals_path = ROOT / "content/inbox.json", ROOT / "content/murals.json"
    inbox = read_json(inbox_path, {"photos": []})
    if not inbox.get("photos"):
        print("Nothing to sort.")
        return
    cats = set(read_json(ROOT / "content/site.json", {}).get("categories", []))
    murals = read_json(murals_path, {"murals": []})

    keep, publish, dropped = [], [], 0
    for p in inbox["photos"]:
        cat = p.get("category")
        if cat == DONT_ADD:
            img = ROOT / str(p.get("image", ""))
            if p.get("image", "").startswith("images/facebook/") and img.is_file():
                img.unlink()
            dropped += 1
        elif cat in cats and p.get("show"):
            publish.append(p)
        else:
            keep.append(p)

    rows = murals.get("murals", [])
    for p in reversed(publish):            # keep the inbox order: newest ends up first
        if p.get("cover"):
            for m in rows:
                if m.get("category") == p["category"]:
                    m["cover"] = False
        rows.insert(0, {"title": "", "category": p["category"], "image": p["image"], "caption": "",
                        "featured": False, "cover": bool(p.get("cover")), "hidden": False})
    murals["murals"] = rows

    print(f"{len(publish)} added to the gallery, {dropped} not added, {len(keep)} still to sort")
    if publish or dropped:
        inbox["photos"] = keep
        write_json(inbox_path, inbox)
        if publish:
            write_json(murals_path, murals)


if __name__ == "__main__":
    main()
