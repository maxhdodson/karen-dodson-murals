"""python tools/test_sort_inbox.py   Also tests check_content.py. Sorting never deletes a photo file; what isn't used is listed in "Removed photos"."""
import json, subprocess, sys, tempfile, shutil
from pathlib import Path

here = Path(__file__).resolve().parent
sys.path.insert(0, str(here))
from check_content import problems  # noqa: E402
with tempfile.TemporaryDirectory() as d:
    root = Path(d); (root / "tools").mkdir(); (root / "content").mkdir(); (root / "images/facebook").mkdir(parents=True)
    for f in ("sort_inbox.py", "keep_removed.py"):
        shutil.copy(here / f, root / "tools" / f)
    P = lambda post, n: f"images/facebook/ig-{post}-{n}.jpg"
    files = [P(a, n) for a in (1, 2, 3) for n in (1, 2, 3)]
    for f in files:
        (root / f).write_bytes(b"\xff\xd8\xff")
    w = lambda n, x: (root / "content" / n).write_text(json.dumps(x), encoding="utf-8")
    r = lambda n: json.loads((root / "content" / n).read_text(encoding="utf-8"))
    post = lambda a, ns, **k: {"photos": [P(a, n) for n in ns], "downloaded": [P(a, n) for n in (1, 2, 3)],
                               "category": "To sort", "show": False, "cover": False, "posted": "2025-01-01", "link": f"L{a}", **k}
    w("site.json", {"categories": ["Castles"]}); w("murals.json", {"murals": []}); w("removed.json", {"photos": []})
    w("inbox.json", {"posts": [post(1, (1, 2), category="Castles", show=True),   # published, one photo taken out
                               post(2, (1, 2, 3), category="Don't add"),          # not wanted
                               post(3, (1, 2))]})                                  # still waiting, one photo taken out
    for f in ("sort_inbox.py", "keep_removed.py", "sort_inbox.py", "keep_removed.py"):   # twice: a second run changes nothing
        subprocess.run([sys.executable, str(root / "tools" / f)], check=True, capture_output=True)
    assert all((root / f).exists() for f in files), "a photo file was deleted"
    site = [m["image"] for m in r("murals.json")["murals"]]
    wait = [p for q in r("inbox.json")["posts"] for p in q["photos"]]
    gone = [m["image"] for m in r("removed.json")["photos"]]
    assert site == [P(1, 1), P(1, 2)] and wait == [P(3, 1), P(3, 2)], (site, wait)
    assert sorted(gone) == sorted([P(1, 3), P(2, 1), P(2, 2), P(2, 3), P(3, 3)]), gone
    assert sorted(site + wait + gone) == sorted(files), "a photo is missing from, or in two of, the three lists"
    assert problems(root) == []
    q = r("inbox.json"); w("inbox.json", {"posts": q["posts"] * 2}); assert len(problems(root)) == 3   # the post, and its two photos
    w("inbox.json", q); (root / P(1, 1)).unlink(); (root / P(3, 1)).unlink(); assert len(problems(root)) == 2
print("ok: no file deleted, every photo is on the site, waiting or in Removed photos")
