# Karen Dodson Murals

A portfolio site for Karen Dodson's murals and paintings, made to feel like a quiet gallery: warm-white walls, the work hung large with room around it, small museum labels (title in italic, category in small capitals), and one dark room at the end where her email is the call to action.

- **Edit content:** `content/murals.json` (photos, categories, captions) and `content/site.json` (bio, contact). Karen edits both through Pages CMS (`.pages.yml`).
- **Look:** `css/style.css`. Fonts are Newsreader (display and labels) and Instrument Sans (text), loaded from Google Fonts. Colours: warm white, near-black, warm greys, one slate accent; no orange. On desktop the work hangs in a five-piece rhythm of sizes, so it never reads as a grid; on phones it's one large work after another.
- **AI-look check:** `node C:/Users/maxhe/SupplierAnalytics/site/tools/ai-look.mjs` on a rendered copy scored 14/100 (hand-made feel) for the gallery redesign on 15 Dec 2026. The main remaining tell, no real town, clears once her content is in.
- **No build step:** plain HTML, CSS and JS, so it runs on GitHub Pages as is.
- **Preview locally:** `python -m http.server 3630` in this folder, then open http://127.0.0.1:3630.
- **Status:** placeholder content only. See `NEEDED-FROM-KAREN.md` for what's needed, and `HOSTING-STEPS.md` for going live (nothing published yet).
