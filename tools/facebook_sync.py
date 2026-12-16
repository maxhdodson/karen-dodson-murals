"""Add Karen's new Facebook photo posts to the site.

Reads her Facebook Page's recent posts. A post with photos and a tag such as #nursery
has its photos saved to images/facebook/ and listed in content/inbox.json ("New from Facebook"
in the editor) as "To sort", with the tag's category as the suggestion. Nothing shows on the
site until Karen picks a category and switches on "Show on site" (tools/sort_inbox.py then
moves it into content/murals.json). Posts without a known tag are left off.
The tag list (tag -> category) is "Facebook tags" in content/site.json, which Karen edits.

    python tools/facebook_sync.py                      # real run (needs FB_PAGE_TOKEN)
    python tools/facebook_sync.py --dry-run            # say what it would add, change nothing
    python tools/facebook_sync.py --sample tools/facebook_sample.json --dry-run
                                                       # test without a token

FB_PAGE_TOKEN is a long-lived Page access token, kept only as a GitHub secret.
Posts already added are listed in content/facebook.json, so a photo Karen removes from
the site is not added back. Uses only the Python standard library.
"""
import argparse
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GRAPH = "https://graph.facebook.com/v26.0"   # Meta keeps each version about two years; update when it retires
POSTS_TO_CHECK = 50
POST_FIELDS = ("id,message,created_time,permalink_url,"
               "attachments{media_type,type,target{id},media{image{src}},"
               "subattachments.limit(50){media_type,type,target{id},media{image{src}}}}")


def read_json(p, default):
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else default


def write_json(p, data, indent):
    p.write_text(json.dumps(data, indent=indent, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")


class Graph:
    def __init__(self, token):
        self.token = token

    def get(self, path, **params):
        params["access_token"] = self.token
        url = path if path.startswith("http") else f"{GRAPH}/{path}?{urllib.parse.urlencode(params)}"
        try:
            with urllib.request.urlopen(url, timeout=60) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            # Meta's error text, never the URL (it holds the token).
            try:
                msg = json.load(e).get("error", {}).get("message", "")
            except Exception:
                msg = ""
            raise SystemExit(f"Facebook said no ({e.code}): {msg}") from None

    def posts(self):
        data = self.get("me/posts", fields=POST_FIELDS, limit=POSTS_TO_CHECK)
        return data.get("data", [])

    def photo_url(self, photo_id, fallback):
        """The largest stored copy of a photo (the post itself only links a 720 px one)."""
        if not photo_id:
            return fallback
        imgs = self.get(photo_id, fields="images").get("images") or []
        best = max(imgs, key=lambda i: i.get("width", 0) * i.get("height", 0), default=None)
        return best["source"] if best else fallback


class Sample:
    """Stands in for Facebook: posts and photo sizes come from a JSON file."""
    def __init__(self, path):
        self.data = read_json(Path(path), {})

    def posts(self):
        return self.data.get("posts", [])

    def photo_url(self, photo_id, fallback):
        return self.data.get("photos", {}).get(photo_id, fallback)


def photos_in(post):
    """(photo id, small url) for every photo in a post, albums included."""
    out = []
    for a in (post.get("attachments") or {}).get("data", []):
        items = (a.get("subattachments") or {}).get("data") or [a]
        for s in items:
            if s.get("media_type") == "photo" or s.get("type") == "photo":
                out.append(((s.get("target") or {}).get("id"), ((s.get("media") or {}).get("image") or {}).get("src")))
    return [p for p in out if p[0] or p[1]]


def category_for(message, tags):
    found = [t.lower() for t in re.findall(r"#(\w+)", message or "")]
    for t in found:
        if t in tags:
            return tags[t]
    return None


def download(url, dest):
    dest.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(url, headers={"User-Agent": "site-photo-sync"})
    with urllib.request.urlopen(req, timeout=120) as r:
        data = r.read()
    if not data[:3] == b"\xff\xd8\xff":
        raise ValueError("not a JPEG")
    dest.write_bytes(data)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true", help="change nothing, just say what would happen")
    ap.add_argument("--sample", help="read posts from this JSON file instead of Facebook")
    args = ap.parse_args()

    if args.sample:
        source = Sample(args.sample)
    else:
        token = os.environ.get("FB_PAGE_TOKEN", "").strip()
        if not token:
            print("No FB_PAGE_TOKEN set: skipping the Facebook check.")
            return
        source = Graph(token)

    site = read_json(ROOT / "content/site.json", {})
    cats = set(site.get("categories", []))
    tags = {}
    for row in site.get("facebookTags", []):
        t, c = str(row.get("tag", "")).lower().lstrip("#").strip(), row.get("category")
        if t and c in cats:
            tags[t] = c
    if not tags:
        print("No Facebook tags in content/site.json: nothing to do.")
        return

    seen_path = ROOT / "content/facebook.json"
    seen = read_json(seen_path, {"added": []})
    done = set(seen["added"])
    inbox_path = ROOT / "content/inbox.json"
    inbox = read_json(inbox_path, {"photos": []})

    new_rows, added_posts, skipped = [], [], 0
    for post in source.posts():
        pid = post.get("id")
        if not pid or pid in done:
            continue
        cat = category_for(post.get("message"), tags)
        photos = photos_in(post)
        if not cat or not photos:
            skipped += 1          # untagged or no photos: left off (picked up later if she adds a tag)
            continue
        safe = re.sub(r"[^0-9A-Za-z_]", "_", pid)
        for n, (photo_id, small) in enumerate(photos, 1):
            rel = f"images/facebook/{safe}-{n}.jpg"
            url = source.photo_url(photo_id, small)
            if args.dry_run:
                print(f"would add {rel}  ({cat}, post {post.get('created_time', '')[:10]})")
            else:
                try:
                    download(url, ROOT / rel)
                except Exception as e:
                    print(f"photo {n} of post {pid} not saved ({type(e).__name__}); will try again next run")
                    break
            new_rows.append({"image": rel, "suggested": cat, "category": "To sort", "show": False,
                             "cover": False, "posted": (post.get("created_time") or "")[:10],
                             "link": post.get("permalink_url", "")})
        else:
            added_posts.append(pid)
            continue
        # a photo failed: drop this post's rows so the whole post is retried next time
        new_rows = [r for r in new_rows if not r["image"].startswith(f"images/facebook/{safe}-")]

    print(f"{len(added_posts)} new posts ({len(new_rows)} photos), {skipped} posts without a tag or photos")
    if args.dry_run or not added_posts:
        return
    inbox["photos"] = new_rows + inbox.get("photos", [])   # newest first
    write_json(inbox_path, inbox, 1)
    seen["added"] = sorted(done | set(added_posts))
    write_json(seen_path, seen, 1)


if __name__ == "__main__":
    sys.exit(main())
