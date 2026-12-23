"""python tools/check_content.py   The last check before the job saves: stops it if something is wrong with the lists.

  - no post is waiting twice, and no photo is waiting twice
  - every photo that is waiting or on the site has its picture file
If either fails, the job stops here: it saves and publishes nothing, and its log says what is wrong.
"""
import json
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def problems(root=ROOT):
    read = lambda n: json.loads((root / "content" / n).read_text(encoding="utf-8"))
    posts, murals = read("inbox.json").get("posts", []), read("murals.json").get("murals", [])
    waiting = [p for q in posts for p in q.get("photos") or [] if p]
    out = [f"post waiting {n} times: {k}" for k, n in Counter(q.get("link") for q in posts if q.get("link")).items() if n > 1]
    out += [f"photo waiting {n} times: {k}" for k, n in Counter(waiting).items() if n > 1]
    for where, images in (("waiting", waiting), ("on the site", [m.get("image") for m in murals if m.get("image")]),
                          ("at the top of the home page", [p for p in [read("site.json").get("topPhoto")] if p])):
        out += [f"no picture file for a photo {where}: {p}" for p in dict.fromkeys(images) if not (root / p).is_file()]
    return out


if __name__ == "__main__":
    bad = problems()
    for b in bad[:50]:
        print(f"::error::{b}")
    print(f"STOPPED: {len(bad)} problems. Nothing was saved or published by this job." if bad else "Lists checked: no doubles, every photo has its file.")
    sys.exit(1 if bad else 0)
