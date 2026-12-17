"""Move the Instagram posts Karen has sorted from content/inbox.json into the gallery.

    python tools/sort_inbox.py

content/inbox.json holds one item per Instagram post (Max, 16 Dec 2026: "each project she posts will be a
single category"). Each item has the post's photos, one category and one "Show on site" switch:
  - a category picked AND "Show on site" on  -> every photo still in the item is added to the top of
                                                content/murals.json, in the post's order; the first one becomes
                                                the category's cover if she ticked Cover
  - "Don't add"                               -> the item is removed and its downloaded photo files deleted
  - anything else ("To sort", or Show off)    -> stays in the list for later
Photos she removed from an item before publishing are deleted too (the item's hidden "downloaded" list
remembers every file the sync saved for that post).
An older inbox with one item per photo ({"photos": [...]}) is regrouped by post first.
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


def group_old_inbox(photos):
    """One item per photo (old format) -> one item per post, keeping the list order."""
    posts, by_link = [], {}
    for p in photos:
        key = p.get("link") or p.get("image")
        if key not in by_link:
            by_link[key] = {"photos": [], "downloaded": [], "suggested": p.get("suggested", ""),
                            "category": "To sort", "show": False, "cover": False,
                            "posted": p.get("posted", ""), "link": p.get("link", "")}
            posts.append(by_link[key])
        post = by_link[key]
        post["photos"].append(p["image"])
        post["downloaded"].append(p["image"])
        # a choice made on any photo of the post carries over to the post
        if p.get("category") not in (None, "", "To sort") and post["category"] == "To sort":
            post["category"] = p["category"]
        post["show"] = post["show"] or bool(p.get("show"))
        post["cover"] = post["cover"] or bool(p.get("cover"))
    return posts


def delete_files(paths):
    for rel in paths:
        if str(rel).startswith("images/facebook/"):
            f = ROOT / rel
            if f.is_file():
                f.unlink()


def main():
    inbox_path, murals_path = ROOT / "content/inbox.json", ROOT / "content/murals.json"
    inbox = read_json(inbox_path, {"posts": []})
    regrouped = False
    if "photos" in inbox:
        inbox = {"posts": group_old_inbox(inbox.get("photos", [])) + inbox.get("posts", [])}
        regrouped = True
    posts = inbox.get("posts", [])
    if not posts:
        print("Nothing to sort.")
        if regrouped:
            write_json(inbox_path, inbox)
        return
    cats = set(read_json(ROOT / "content/site.json", {}).get("categories", []))
    murals = read_json(murals_path, {"murals": []})

    keep, publish, dropped = [], [], 0
    for post in posts:
        cat = post.get("category")
        photos = [p for p in (post.get("photos") or []) if p]
        if cat == DONT_ADD:
            delete_files(set(post.get("downloaded") or []) | set(photos))
            dropped += 1
        elif cat in cats and post.get("show") and photos:
            publish.append((post, photos))
            delete_files(set(post.get("downloaded") or []) - set(photos))   # photos she took out
        else:
            keep.append(post)

    rows = murals.get("murals", [])
    added = 0
    for post, photos in reversed(publish):      # keep the inbox order: newest post ends up first
        if post.get("cover"):
            for m in rows:
                if m.get("category") == post["category"]:
                    m["cover"] = False
        new = [{"title": "", "category": post["category"], "image": img, "caption": "",
                "featured": False, "cover": bool(post.get("cover")) and n == 0, "hidden": False}
               for n, img in enumerate(photos)]
        # A post with several photos is one mural: group them (Max, 17 Dec 2026). The name is
        # "<page> <n>", the next number not used on that page yet; Karen can rename it in the editor.
        if len(new) > 1:
            used = {str(m.get("project") or "") for m in rows}
            k = 1
            while f"{post['category']} {k}" in used:
                k += 1
            for m in new:
                m["project"] = f"{post['category']} {k}"
        rows[0:0] = new
        added += len(new)
    murals["murals"] = rows

    print(f"{len(publish)} posts ({added} photos) added to the gallery, {dropped} posts not added, "
          f"{len(keep)} posts still to sort" + (" (regrouped by post)" if regrouped else ""))
    if publish or dropped or regrouped:
        inbox["posts"] = keep
        write_json(inbox_path, inbox)
        if publish:
            write_json(murals_path, murals)


if __name__ == "__main__":
    main()
