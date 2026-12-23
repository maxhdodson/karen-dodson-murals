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
  - --older reads further back than the last 50 posts (up to 2000), for a one-off catch-up.
    At most 100 posts are added per run, newest first; run it again for the rest.
  - A photo that is already on the site (same picture, even if Instagram cropped it) is left
    out. This needs Pillow; without it every photo goes to the inbox.

    python tools/facebook_sync.py                      # real run (needs FB_PAGE_TOKEN)
    python tools/facebook_sync.py --dry-run            # say what it would add, change nothing
    python tools/facebook_sync.py --sample tools/facebook_sample.json --dry-run
                                                       # test without a token

FB_PAGE_TOKEN is a long-lived Page access token, kept only as a GitHub secret.
Posts already seen are listed in content/facebook.json, so a photo Karen removes is not added
back. Uses the Python standard library, plus Pillow for the already-on-the-site check.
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
POSTS_TO_CHECK = 50          # each morning: the newest 50 posts
OLDER_POSTS_MAX = 2000       # --older: follow Meta's "next page" links up to this many posts
ADD_PER_RUN = 100            # never add more posts than this in one run, newest first
                             # (posts left out as already on the site don't count)
MAX_EDGE = 2000              # photos are saved at most this long on their long edge
SAME_PHOTO_BITS = 24         # photos whose 256-bit fingerprints differ in at most this many bits
                             # count as the same photo [Estimate, tested on her site photos]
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
        return self.get_url(f"{GRAPH}/{path}?{urllib.parse.urlencode(params)}")

    def get_url(self, url):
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

    def instagram_posts(self, most=POSTS_TO_CHECK):
        page = self.get("me", fields="instagram_business_account")   # "me" is the Page (Page token)
        ig = (page.get("instagram_business_account") or {}).get("id")
        if not ig:
            raise GraphError("no Instagram account is linked to the Facebook Page")
        return [from_instagram(m) for m in self.all_pages(f"{ig}/media", IG_FIELDS, most)]

    def facebook_posts(self, most=POSTS_TO_CHECK):
        return [from_facebook(p) for p in self.all_pages("me/posts", FB_FIELDS, most)]

    def all_pages(self, path, fields, most):
        """Posts, newest first, following Meta's "next page" links until `most` are read."""
        page = self.get(path, fields=fields, limit=min(most, 50))
        out = page.get("data", [])
        while len(out) < most and (page.get("paging") or {}).get("next") and page.get("data"):
            page = self.get_url(page["paging"]["next"])   # the link holds the token: never printed
            out += page.get("data", [])
        return out[:most]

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

    def instagram_posts(self, most=POSTS_TO_CHECK):
        if "instagram" not in self.data:
            raise GraphError("no Instagram account is linked to the Facebook Page (sample)")
        return [from_instagram(m) for m in self.data["instagram"][:most]]

    def facebook_posts(self, most=POSTS_TO_CHECK):
        return [from_facebook(p) for p in self.data.get("posts", [])[:most]]

    def photo_url(self, photo_id, fallback):
        return self.data.get("photos", {}).get(photo_id, fallback)


def read_posts(source, which, most):
    if which in ("auto", "instagram"):
        try:
            posts = source.instagram_posts(most)
            print(f"Read {len(posts)} recent Instagram posts.")
            return posts
        except GraphError as e:
            if which == "instagram":
                raise SystemExit(f"Instagram said no ({e})")
            print(f"Instagram couldn't be read ({e}). Reading the Facebook Page instead.")
    try:
        posts = source.facebook_posts(most)
    except GraphError as e:
        raise SystemExit(f"Facebook said no ({e})")
    print(f"Read {len(posts)} recent Facebook posts.")
    return posts


# --- already on the site? -----------------------------------------------------------------
# Each photo is shrunk to grey and given a 256-bit fingerprint (a difference hash: one bit per
# "brighter than the pixel to its right" on a 17x16 copy). The same photo gives nearly the same
# bits after resizing or recompressing. Instagram often crops a photo (square, 4:5 or 1.91:1), so
# when the shapes differ, the narrower one is slid along the other at 40 px to find where it
# sits, then the fingerprints are compared there. Tested on her 344 site photos: different
# murals stay 39+ bits apart; Instagram-style crops of the same photo land within 25 (about 1
# in 100 crops is missed and just goes to the inbox). [Estimate]

def small_grey(path, edge=160):
    from PIL import Image, ImageOps
    with Image.open(path) as im:
        im.draft("L", (edge * 2, edge * 2))       # JPEGs decode straight at a small size: fast
        im = ImageOps.exif_transpose(im).convert("L")
        im.thumbnail((edge, edge))
        return im


def fingerprint(im):
    from PIL import Image
    px = im.resize((17, 16), Image.LANCZOS).tobytes()
    bits = 0
    for r in range(16):
        for c in range(16):
            bits = (bits << 1) | (px[r * 17 + c] > px[r * 17 + c + 1])
    return bits


class Look:
    """A photo, small: its grey copy, fingerprint, and 40 px copies for finding a crop."""
    def __init__(self, grey):
        from PIL import Image, ImageOps
        self.g, self.fp = grey, fingerprint(grey)
        w, h = grey.size
        self.r = w / h
        even = ImageOps.autocontrast(grey, cutoff=1)
        self.by_h = even.resize((max(1, round(40 * self.r)), 40), Image.BILINEAR)
        self.by_w = even.resize((40, max(1, round(40 / self.r))), Image.BILINEAR)


def _bits(a, b):
    return bin(a ^ b).count("1")


def _within(small, big):
    """Bits apart if `small` is a crop of `big`."""
    from PIL import Image, ImageChops, ImageStat
    if abs(small.r - big.r) <= 0.02:
        return _bits(small.fp, big.fp)
    off = lambda a, b: ImageStat.Stat(ImageChops.difference(a, b)).mean[0]
    W, H = small.g.size
    if small.r < big.r:              # trimmed at the sides
        a, b = small.by_h, big.by_h
        x = min(range(b.width - a.width + 1), key=lambda x: off(a, b.crop((x, 0, x + a.width, 40))))
        wide = big.g.resize((round(H * big.r), H), Image.BILINEAR)
        c = round(x * H / 40)
        boxes = [(c + d, 0, c + d + W, H) for d in range(-3, 4)]
    else:                            # trimmed at the top and bottom
        a, b = small.by_w, big.by_w
        y = min(range(b.height - a.height + 1), key=lambda y: off(a, b.crop((0, y, 40, y + a.height))))
        wide = big.g.resize((W, round(W / big.r)), Image.BILINEAR)
        c = round(y * W / 40)
        boxes = [(0, c + d, W, c + d + H) for d in range(-3, 4)]
    fits = [bx for bx in boxes if bx[0] >= 0 and bx[1] >= 0 and bx[2] <= wide.width and bx[3] <= wide.height]
    return min(_bits(small.fp, fingerprint(wide.crop(bx))) for bx in fits or boxes[3:4])


def distance(a, b):
    """Bits apart, allowing either photo to be a crop of the other."""
    return min(_within(a, b), _within(b, a))


class SitePhotos:
    """Every photo on the site (and waiting in the inbox), loaded small, the first time it's needed."""
    def __init__(self, inbox):
        self.paths = []
        for m in read_json(ROOT / "content/murals.json", {}).get("murals", []):
            self.paths.append(m.get("image"))
        for p in inbox.get("posts", []):
            self.paths += p.get("photos") or []
        for p in inbox.get("photos", []):
            self.paths.append(p.get("image"))
        # Photos she took off or said no to: the same picture in a new post doesn't come back.
        for r in read_json(ROOT / "content/removed.json", {}).get("photos", []):
            self.paths.append(r.get("image"))
        self.paths = list(dict.fromkeys(p for p in self.paths if p and (ROOT / p).exists()))
        self.loaded = None

    def available(self):
        try:
            import PIL  # noqa: F401
            return True
        except ImportError:
            return False

    def match(self, path):
        """The site photo this one already is, or None."""
        if self.loaded is None:
            self.loaded = []
            for p in self.paths:
                try:
                    self.loaded.append((p, Look(small_grey(ROOT / p))))
                except Exception:
                    pass
            print(f"Comparing new photos with the {len(self.loaded)} already on the site.")
        new = Look(small_grey(path))
        for p, im in self.loaded:
            if distance(new, im) <= SAME_PHOTO_BITS:
                return p
        return None

    def add(self, rel):
        if self.loaded is not None:
            self.loaded.append((rel, Look(small_grey(ROOT / rel))))


# --- the rest ------------------------------------------------------------------------------

def category_for(caption, tags):
    for t in re.findall(r"#(\w+)", caption or ""):
        if t.lower() in tags:
            return tags[t.lower()]
    return ""


def shrink(path, edge=MAX_EDGE):
    """Make a photo at most `edge` px on its long side (Instagram's can be 4096). Needs Pillow."""
    try:
        from PIL import Image, ImageOps
    except ImportError:
        return False
    with Image.open(path) as raw:
        if max(raw.size) <= edge:
            return False
        icc = raw.info.get("icc_profile")
        im = ImageOps.exif_transpose(raw).convert("RGB")
    im.thumbnail((edge, edge), Image.LANCZOS)
    kw = dict(quality=90, subsampling=0, optimize=True, progressive=True)
    if icc:
        kw["icc_profile"] = icc
    im.save(path, "JPEG", **kw)
    return True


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
    ap.add_argument("--older", action="store_true",
                    help=f"read back up to {OLDER_POSTS_MAX} posts, not just the last {POSTS_TO_CHECK}")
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

    waiting = {p.get("link") for p in inbox.get("posts", []) + inbox.get("photos", [])}
    new_rows, new_known, to_add = [], [], []
    counts = {"added": 0, "copy": 0, "video": 0, "start": 0, "same": 0, "same_photos": 0, "later": 0}
    # oldest first, so a post and its Facebook copy meet in the right order
    for post in sorted(read_posts(source, args.source, OLDER_POSTS_MAX if args.older else POSTS_TO_CHECK),
                       key=lambda p: p.get("time") or ""):
        if not post["id"]:
            continue
        rec = {"source": post["source"], "id": post["id"], "time": post["time"], "key": caption_key(post["caption"])}
        if any(k["id"] == rec["id"] for k in known + new_known):
            continue
        if post["link"] and post["link"] in waiting:   # in "New photos" already, but never noted: note it, add nothing
            counts["copy"] += 1
            new_known.append(rec)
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
        to_add.append((post, rec))

    # newest first; past ADD_PER_RUN, the older ones wait (unnoted) for the next run
    to_add.sort(key=lambda pr: pr[0].get("time") or "", reverse=True)
    site_photos = SitePhotos(inbox)
    check = site_photos.available() and not args.dry_run
    if not check and not args.dry_run:
        print("Pillow isn't installed: not checking for photos already on the site.")
    for i, (post, rec) in enumerate(to_add):
        if counts["added"] >= ADD_PER_RUN:
            counts["later"] = len(to_add) - i      # left unnoted: the next --older run gets them
            break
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
                    shrink(ROOT / rel)
                except Exception as e:
                    print(f"photo {n} of post {post['id']} not saved ({type(e).__name__}); will try again next run")
                    rows = None
                    break
                on_site = check and site_photos.match(ROOT / rel)
                if on_site:
                    print(f"{rel} left out: already on the site as {on_site}")
                    (ROOT / rel).unlink()
                    counts["same_photos"] += 1
                    continue
                if check:
                    site_photos.add(rel)
            rows.append(rel)
        if rows == []:
            counts["same"] += 1           # every photo of this post is on the site already
            new_known.append(dict(rec, onSite=True))
            continue
        if rows is not None:
            # one item per post: Karen picks one page for the whole post (Max, 16 Dec 2026)
            rows = [{"photos": rows, "downloaded": list(rows), "suggested": cat, "category": "To sort",
                     "show": False, "cover": False, "posted": (post["time"] or "")[:10], "link": post["link"]}]
        if rows is None:
            for r in (ROOT / "images/facebook").glob(f"{safe}-*.jpg"):
                r.unlink()                # leave nothing half-saved; the whole post is retried
            continue
        new_rows += rows                  # newest first
        new_known.append(rec)
        counts["added"] += 1

    print(f"{counts['added']} new posts ({sum(len(r['photos']) for r in new_rows)} photos) added. Left off: "
          f"{counts['copy']} copies of posts already seen, {counts['video']} video posts, "
          f"{counts['same']} posts already on the site; {counts['same_photos']} photos in all left out as already on the site"
          + (f", {counts['start']} recent posts noted on this first run (--backfill adds them)" if counts["start"] else ""))
    if counts["later"]:
        print(f"{counts['later']} older posts not added yet ({ADD_PER_RUN} per run): run again with --older for them.")
    if args.dry_run or not new_known:
        return
    if new_rows:
        # newest post first, also when a catch-up run brings older posts in after newer ones
        merged = sorted(new_rows + inbox.get("posts", []), key=lambda r: r.get("posted") or "", reverse=True)
        if "photos" in inbox:             # old one-item-per-photo list: sort_inbox.py regroups it
            inbox["posts"] = merged
        else:
            inbox = {"posts": merged}
        write_json(inbox_path, inbox, 1)
    seen["posts"] = sorted(known + new_known, key=lambda k: k.get("time") or "", reverse=True)
    write_json(seen_path, seen, 1)


if __name__ == "__main__":
    sys.exit(main())
