"""Add Karen's new Instagram photo posts to the site's "To sort" list.

Karen posts on Instagram, and Instagram copies each post to her Facebook Page. Each morning this
reads her recent Instagram posts (through the Facebook Page they are linked to). Every new photo
post, tagged or not, has its photos saved to images/facebook/ and listed in content/inbox.json
("New photos" in the editor) as "To sort". Nothing shows on the site until Karen picks a category
and switches on "Show on site" (tools/sort_inbox.py then moves it into content/murals.json).

  - A #tag from the tag list ("Photo tags" in content/site.json) only fills in the "Suggested"
    category. Her other hashtags (#mural etc.) are ignored. No known tag: no suggestion.
  - Videos and reels are skipped (a carousel's photos are kept, its videos are not).
  - If her Instagram can't be read (not linked to the Page yet, or the permission is missing),
    it reads the Facebook Page's posts instead.
  - A post is never added twice: Instagram's copy on Facebook is matched by its caption and time.
  - The first run only takes note of her recent posts (they are mostly on the site already).
    New posts after that come in. --backfill adds the recent ones too.

    python tools/facebook_sync.py                      # real run (needs FB_PAGE_TOKEN)
    python tools/facebook_sync.py --dry-run            # say what it would add, change nothing
    python tools/facebook_sync.py --sample tools/facebook_sample.json --dry-run
                                                       # test without a token

FB_PAGE_TOKEN is a long-lived Page access token, kept only as a GitHub secret.
Posts already seen are listed in content/facebook.json, so a photo Karen removes is not added
back. Uses only the Python standard library.
"""
import argparse
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GRAPH = "https://graph.facebook.com/v27.0"   # Meta keeps each version about two years; update when it retires
POSTS_TO_CHECK = 50
FB_FIELDS = ("id,message,created_time,permalink_url,"
             "attachments{media_type,type,target{id},media{image{src}},"
             "subattachments.limit(50){media_type,type,target{id},media{image{src}}}}")
IG_FIELDS = ("id,caption,media_type,media_product_type,media_url,permalink,timestamp,"
             "children{id,media_type,media_url}")
SAME_POST_WITHIN = timedelta(days=2)       # Instagram's copy reaches Facebook within minutes [Estimate]
NO_CAPTION_WITHIN = timedelta(minutes=30)  # posts with no caption must be this close to count as one


class GraphError(Exception):
    pass


def read_json(p, default):
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else default


def write_json(p, data, indent):
    p.write_text(json.dumps(data, indent=indent, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")


def when(s):
    """Meta's times look like 2026-12-10T15:00:00+0000."""
    try:
        return datetime.strptime(s, "%Y-%m-%dT%H:%M:%S%z")
    except (TypeError, ValueError):
        return None


def caption_key(text):
    """Letters and digits of the caption's start: the same on Instagram and on its Facebook copy."""
    return re.sub(r"[\W_]+", "", (text or "").lower())[:80]


def same_post(a, b):
    ta, tb = when(a.get("time")), when(b.get("time"))
    if not ta or not tb:
        return False
    gap = abs(ta - tb)
    if a.get("key") and b.get("key"):
        return a["key"] == b["key"] and gap <= SAME_POST_WITHIN
    return not a.get("key") and not b.get("key") and gap <= NO_CAPTION_WITHIN


# --- reading posts -------------------------------------------------------------------------
# Every source gives posts as {source, id, time, caption, link, photos: [(photo id, url)], videos}.

def from_instagram(m):
    items = (m.get("children") or {}).get("data") if m.get("media_type") == "CAROUSEL_ALBUM" else [m]
    photos = [(None, c["media_url"]) for c in items or [] if c.get("media_type") == "IMAGE" and c.get("media_url")]
    return {"source": "instagram", "id": m.get("id"), "time": m.get("timestamp"), "caption": m.get("caption"),
            "link": m.get("permalink", ""), "photos": photos,
            "videos": sum(1 for c in items or [] if c.get("media_type") == "VIDEO")}


def from_facebook(post):
    photos, videos = [], 0
    for a in (post.get("attachments") or {}).get("data", []):
        for s in (a.get("subattachments") or {}).get("data") or [a]:
            if s.get("media_type") == "photo" or s.get("type") == "photo":
                photos.append(((s.get("target") or {}).get("id"), ((s.get("media") or {}).get("image") or {}).get("src")))
            elif "video" in str(s.get("media_type", "")) + str(s.get("type", "")):
                videos += 1
    return {"source": "facebook", "id": post.get("id"), "time": post.get("created_time"), "caption": post.get("message"),
            "link": post.get("permalink_url", ""), "photos": [p for p in photos if p[0] or p[1]], "videos": videos}


class Graph:
    def __init__(self, token):
        self.token = token

    def get(self, path, **params):
        params["access_token"] = self.token
        url = f"{GRAPH}/{path}?{urllib.parse.urlencode(params)}"
        try:
            with urllib.request.urlopen(url, timeout=60) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            # Meta's error text, never the URL (it holds the token).
            try:
                msg = json.load(e).get("error", {}).get("message", "")
            except Exception:
                msg = ""
            raise GraphError(f"{e.code}: {msg}") from None
        except urllib.error.URLError as e:
            raise GraphError(f"no answer ({type(e.reason).__name__})") from None

    def instagram_posts(self):
        page = self.get("me", fields="instagram_business_account")   # "me" is the Page (Page token)
        ig = (page.get("instagram_business_account") or {}).get("id")
        if not ig:
            raise GraphError("no Instagram account is linked to the Facebook Page")
        return [from_instagram(m) for m in self.get(f"{ig}/media", fields=IG_FIELDS, limit=POSTS_TO_CHECK).get("data", [])]

    def facebook_posts(self):
        return [from_facebook(p) for p in self.get("me/posts", fields=FB_FIELDS, limit=POSTS_TO_CHECK).get("data", [])]

    def photo_url(self, photo_id, fallback):
        """The largest stored copy of a Facebook photo (the post itself only links a 720 px one)."""
        if not photo_id:
            return fallback
        imgs = self.get(photo_id, fields="images").get("images") or []
        best = max(imgs, key=lambda i: i.get("width", 0) * i.get("height", 0), default=None)
        return best["source"] if best else fallback


class Sample:
    """Stands in for Meta: posts and photo sizes come from a JSON file."""
    def __init__(self, path):
        self.data = read_json(Path(path), {})

    def instagram_posts(self):
        if "instagram" not in self.data:
            raise GraphError("no Instagram account is linked to the Facebook Page (sample)")
        return [from_instagram(m) for m in self.data["instagram"]]

    def facebook_posts(self):
        return [from_facebook(p) for p in self.data.get("posts", [])]

    def photo_url(self, photo_id, fallback):
        return self.data.get("photos", {}).get(photo_id, fallback)


def read_posts(source, which):
    if which in ("auto", "instagram"):
        try:
            posts = source.instagram_posts()
            print(f"Read {len(posts)} recent Instagram posts.")
            return posts
        except GraphError as e:
            if which == "instagram":
                raise SystemExit(f"Instagram said no ({e})")
            print(f"Instagram couldn't be read ({e}). Reading the Facebook Page instead.")
    try:
        posts = source.facebook_posts()
    except GraphError as e:
        raise SystemExit(f"Facebook said no ({e})")
    print(f"Read {len(posts)} recent Facebook posts.")
    return posts


# --- the rest ------------------------------------------------------------------------------

def category_for(caption, tags):
    for t in re.findall(r"#(\w+)", caption or ""):
        if t.lower() in tags:
            return tags[t.lower()]
    return ""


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
    ap.add_argument("--sample", help="read posts from this JSON file instead of Meta")
    ap.add_argument("--source", choices=["auto", "instagram", "facebook"], default="auto",
                    help="auto (default): Instagram, or the Facebook Page if Instagram can't be read")
    ap.add_argument("--backfill", action="store_true", help="on the first run, add her recent posts too")
    args = ap.parse_args()

    if args.sample:
        source = Sample(args.sample)
    else:
        token = os.environ.get("FB_PAGE_TOKEN", "").strip()
        if not token:
            print("No FB_PAGE_TOKEN set: skipping the Instagram check.")
            return
        source = Graph(token)

    site = read_json(ROOT / "content/site.json", {})
    cats = set(site.get("categories", []))
    tags = {}
    for row in site.get("facebookTags", []):
        t, c = str(row.get("tag", "")).lower().lstrip("#").strip(), row.get("category")
        if t and c in cats:
            tags[t] = c

    seen_path = ROOT / "content/facebook.json"
    first_run = not seen_path.exists()
    seen = read_json(seen_path, {"posts": []})
    known = seen.setdefault("posts", [])
    inbox_path = ROOT / "content/inbox.json"
    inbox = read_json(inbox_path, {"posts": []})

    new_rows, new_known, counts = [], [], {"added": 0, "copy": 0, "video": 0, "start": 0}
    # oldest first, so a post and its Facebook copy meet in the right order
    for post in sorted(read_posts(source, args.source), key=lambda p: p.get("time") or ""):
        if not post["id"]:
            continue
        rec = {"source": post["source"], "id": post["id"], "time": post["time"], "key": caption_key(post["caption"])}
        if any(k["id"] == rec["id"] for k in known + new_known):
            continue
        if any(same_post(rec, k) for k in known + new_known):
            counts["copy"] += 1           # the same post seen before through the other source
            new_known.append(rec)
            continue
        if not post["photos"]:
            counts["video"] += post["videos"] > 0   # videos, reels and text-only posts are left off
            new_known.append(rec)
            continue
        if first_run and not args.backfill:
            counts["start"] += 1          # first run: note it, don't add it
            new_known.append(rec)
            continue

        cat = category_for(post["caption"], tags)
        prefix = "ig-" if post["source"] == "instagram" else ""
        safe = prefix + re.sub(r"[^0-9A-Za-z_]", "_", post["id"])
        rows = []
        for n, (photo_id, small) in enumerate(post["photos"], 1):
            rel = f"images/facebook/{safe}-{n}.jpg"
            if args.dry_run:
                print(f"would add {rel}  ({cat or 'no suggestion'}, posted {(post['time'] or '')[:10]})")
            else:
                try:
                    download(source.photo_url(photo_id, small), ROOT / rel)
                except Exception as e:
                    print(f"photo {n} of post {post['id']} not saved ({type(e).__name__}); will try again next run")
                    rows = None
                    break
            rows.append(rel)
        if rows is not None:
            # one item per post: Karen picks one page for the whole post (Max, 16 Dec 2026)
            rows = [{"photos": rows, "downloaded": list(rows), "suggested": cat, "category": "To sort",
                     "show": False, "cover": False, "posted": (post["time"] or "")[:10], "link": post["link"]}]
        if rows is None:
            for r in (ROOT / "images/facebook").glob(f"{safe}-*.jpg"):
                r.unlink()                # leave nothing half-saved; the whole post is retried
            continue
        new_rows = rows + new_rows        # newest first
        new_known.append(rec)
        counts["added"] += 1

    print(f"{counts['added']} new posts ({sum(len(r['photos']) for r in new_rows)} photos) added. Left off: "
          f"{counts['copy']} copies of posts already seen, {counts['video']} video posts"
          + (f", {counts['start']} recent posts noted on this first run (--backfill adds them)" if counts["start"] else ""))
    if args.dry_run or not new_known:
        return
    if new_rows:
        if "photos" in inbox:             # old one-item-per-photo list: sort_inbox.py regroups it
            inbox["posts"] = new_rows + inbox.get("posts", [])
        else:
            inbox = {"posts": new_rows + inbox.get("posts", [])}
        write_json(inbox_path, inbox, 1)
    seen["posts"] = sorted(known + new_known, key=lambda k: k.get("time") or "", reverse=True)
    write_json(seen_path, seen, 1)


if __name__ == "__main__":
    sys.exit(main())
