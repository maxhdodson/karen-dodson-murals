# Karen Dodson Murals

A portfolio site for Karen Dodson's murals and paintings, made to feel like a painter's studio wall: square photos taped up, handwritten notes, one strong colour band, and her email as the big call to action.

- **Edit content:** `content/murals.json` (photos, categories, captions) and `content/site.json` (bio, contact). Karen edits both through Pages CMS (`.pages.yml`).
- **Look:** `css/style.css`. Fonts are Fraunces (headings), Caveat (handwritten notes) and Source Sans 3 (body), loaded from Google Fonts. The colours at the top are placeholders, to be swapped for colours from her real murals.
- **AI-look check:** `node C:/Users/maxhe/SupplierAnalytics/site/tools/ai-look.mjs` on a rendered copy scored 14/100 (hand-made feel) on 15 Dec 2026. The remaining tell, no town or real photo, clears once her content is in.
- **No build step:** plain HTML, CSS and JS, so it runs on GitHub Pages as is.
- **Preview locally:** `python -m http.server 3630` in this folder, then open http://127.0.0.1:3630.
- **Status:** placeholder content only. See `NEEDED-FROM-KAREN.md` for what's needed, and `HOSTING-STEPS.md` for going live (nothing published yet).
