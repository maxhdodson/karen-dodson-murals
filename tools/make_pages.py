"""Make one page per category (e.g. nurseries/index.html) from content/site.json.

Run after the category list changes:  python tools/make_pages.py
The GitHub Action runs it too, so pages appear on their own when Karen adds a category.
Pages for categories no longer listed are removed (only folders this script made: they hold a .category-page marker).
"""
import hashlib, json, re, shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower().replace("&", "and")).strip("-")

TEMPLATE = """<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{name} · Karen Dodson Murals</title>
  <meta name="description" content="{name}: photos of my work. Karen Dodson, mural painter in Frisco, Texas.">
  <link rel="icon" href="../favicon.svg" type="image/svg+xml">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Newsreader:ital,opsz,wght@0,6..72,300;0,6..72,400;1,6..72,300;1,6..72,400&family=Instrument+Sans:wght@400;500;600&display=swap">
  <link rel="stylesheet" href="../css/style.css?v={v}">
</head>
<body data-root="../" data-category="{slug}">
  <a class="skip" href="#hang">Skip to the photos</a>
  <header class="top">
    <a class="top-name" href="../">Karen Dodson Murals</a>
    <a class="back top-back" href="../#gallery">← All my work</a>
    <nav aria-label="Sections"><a href="../#gallery">Gallery</a><a href="../#about">About</a><a href="#contact">Contact</a></nav>
  </header>

  <main>
    <div class="cat-top">
      <a class="back" href="../#gallery">← All my work</a>
      <h1 id="cat-h">{name}</h1>
    </div>
    <section class="cat-work" aria-labelledby="cat-h">
      <div class="hang" id="hang"></div>
    </section>
    <p class="cat-next"><a class="back" href="../#gallery">← All my work</a></p>

    <section id="contact" class="contact on-dark" aria-labelledby="contact-h">
      <h2 id="contact-h">Tell me about your wall</h2>
      <a class="big-mail" id="email-big" href="#"></a>
      <p class="contact-more"><a id="call" href="#"></a><a id="fb" href="#" target="_blank" rel="noopener">Facebook</a><a id="ig" href="#" target="_blank" rel="noopener">Instagram</a><a id="tt" href="#" target="_blank" rel="noopener">Thumbtack</a></p>
      <form class="form" id="form" method="POST" hidden>
        <label>Your name <input name="name" required autocomplete="name"></label>
        <label>Your email <input name="email" type="email" required autocomplete="email"></label>
        <label>Your wall: which room, how big, any ideas <textarea name="message" rows="5" required></textarea></label>
        <input class="hp" type="checkbox" name="botcheck" tabindex="-1" autocomplete="off" aria-hidden="true">
        <button class="btn" type="submit">Send</button>
        <p class="form-note" id="form-note" role="status" aria-live="polite"></p>
      </form>
    </section>
  </main>

  <footer class="foot on-dark"><p>© <span id="year"></span> Karen Dodson Murals</p></footer>

  <dialog class="viewer" id="viewer" aria-label="Photo, larger">
    <button class="viewer-close" id="viewer-close" aria-label="Close">×</button>
    <img id="viewer-img" alt="">
    <p class="viewer-label" id="viewer-cap"></p>
  </dialog>

  <script src="../js/site.js?v={v}"></script>
</body>
</html>
"""

def version():
    """Short fingerprint of the style and script files. Browsers may keep css/js for 4 hours
    (Cloudflare's browser cache on karendodson.com), so every page asks for ?v=<fingerprint>:
    a changed file gets a new address and every visitor gets it at once (Max, 17 Dec 2026)."""
    h = hashlib.sha1()
    for f in ("css/style.css", "js/site.js"):
        h.update((ROOT / f).read_bytes().replace(b"\r\n", b"\n"))
    return h.hexdigest()[:10]

def main():
    site = json.loads((ROOT / "content/site.json").read_text(encoding="utf-8"))
    v = version()
    home = ROOT / "index.html"
    html = home.read_text(encoding="utf-8")
    html = re.sub(r'href="css/style\.css(\?v=\w+)?"', f'href="css/style.css?v={v}"', html)
    html = re.sub(r'src="js/site\.js(\?v=\w+)?"', f'src="js/site.js?v={v}"', html)
    home.write_text(html, encoding="utf-8", newline="\n")
    wanted = {slug(c): c for c in site.get("categories", [])}
    # Group pages (content/groups.json, e.g. "Canvas Paintings"): same page; site.js fills it with covers.
    groups_file = ROOT / "content/groups.json"
    if groups_file.exists():
        for g in json.loads(groups_file.read_text(encoding="utf-8")).get("groups", []):
            if g.get("name"):
                wanted[slug(g["name"])] = g["name"]
    for d in ROOT.iterdir():
        if d.is_dir() and (d / ".category-page").exists() and d.name not in wanted:
            shutil.rmtree(d)
    for s, name in wanted.items():
        d = ROOT / s
        d.mkdir(exist_ok=True)
        (d / ".category-page").write_text("made by tools/make_pages.py\n", encoding="utf-8")
        html = TEMPLATE.replace("{name}", name.replace("&", "&amp;")).replace("{slug}", s).replace("{v}", v)
        (d / "index.html").write_text(html, encoding="utf-8", newline="\n")
    print(f"{len(wanted)} category and group pages")

if __name__ == "__main__":
    main()
