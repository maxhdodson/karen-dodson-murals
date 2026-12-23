// Karen Dodson Murals. Fills the page from content/site.json and content/murals.json,
// the two files Karen edits through Pages CMS (and that the Facebook sync adds to).
// Home page: one big cover photo per category. Category pages (/<slug>/): every photo in that category.
(async function () {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const root = document.body.dataset.root || "";          // "" on the home page, "../" on a category page
  const src = (p) => (/^(https?:)?\/\//.test(p) ? p : root + p);
  const slug = (s) => String(s).toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

  // Title over the main photo (Max, 16 Dec 2026): measure how bright the photo is where the
  // white title sits, and darken it only as much as needed for the letters to read.
  // Rule: the area behind the title should be just dark enough for the
  // white letters to stand out; TARGET is the brightness we bring it down to (lower = darker).
  // If the photo can't be measured (e.g. hosted on another site), the CSS default tint stays.
  function tintForTitle(img) {
    const TARGET = 0.38, MAX_TINT = 0.45;   // Max, 16 Dec 2026: 0.25 was too dark
    const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
    const measure = () => {
      try {
        const w = 64, h = Math.max(1, Math.round(64 * img.naturalHeight / img.naturalWidth));
        const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
        const cx = cv.getContext("2d", { willReadFrequently: true });
        cx.drawImage(img, 0, 0, w, h);
        // The title covers roughly the middle of the picture: 10-90% across, 25-75% down.
        const x0 = Math.round(w * 0.1), y0 = Math.round(h * 0.25);
        const px = cx.getImageData(x0, y0, Math.round(w * 0.8), Math.max(1, Math.round(h * 0.5))).data;
        let sum = 0, n = 0;
        for (let i = 0; i < px.length; i += 4) {
          sum += 0.2126 * lin(px[i]) + 0.7152 * lin(px[i + 1]) + 0.0722 * lin(px[i + 2]); n++;
        }
        const L = sum / n;
        const tint = Math.min(MAX_TINT, Math.max(0, 1 - TARGET / L));
        img.closest(".opening-work").style.setProperty("--hero-tint", tint.toFixed(2));
      } catch (e) { /* keep the CSS default */ }
    };
    if (img.complete && img.naturalWidth) measure(); else img.addEventListener("load", measure, { once: true });
  }

  const [site, data, sizes, groupData] = await Promise.all([
    fetch(root + "content/site.json").then((r) => r.json()),
    fetch(root + "content/murals.json").then((r) => r.json()),
    fetch(root + "content/images.json").then((r) => r.json()).catch(() => ({})),
    fetch(root + "content/groups.json").then((r) => r.json()).catch(() => ({})),
  ]);

  // Lighter copies (tools/make_web_images.py): phones get the 1200 px one, laptops the 2000 px
  // (Max, 16 Dec 2026). The full-size original opens when a photo is tapped (viewer).
  // Pictures are one column: full width, and on laptops at most 88% of the screen height,
  // so `sizes` says how wide each one really shows.
  const pic = (p, vh = 88, sizesAttr) => {
    const e = sizes[p];
    if (!e || !e.web || !e.web.length) return `src="${esc(src(p))}"`;
    const set = e.web.map(([f, w]) => `${src(f)} ${w}w`);
    if (e.web.length < 2) set.push(`${src(p)} ${e.w}w`);   // original under ~2200 px stands in for the 2000 copy
    const fit = vh ? `(min-width: 900px) min(100vw, ${((vh * e.w) / e.h).toFixed(1)}vh), ` : "";
    return `src="${esc(src(e.web[e.web.length - 1][0]))}" srcset="${esc(set.join(", "))}" ` +
      `sizes="${sizesAttr || fit + "100vw"}" width="${e.w}" height="${e.h}"`;
  };
  const setPic = (img, p, vh) => {
    const t = document.createElement("template");
    t.innerHTML = `<img ${pic(p, vh)}>`;
    for (const a of ["srcset", "sizes", "width", "height", "src"]) {
      const v = t.content.firstChild.getAttribute(a);
      if (v) img.setAttribute(a, v); else img.removeAttribute(a);
    }
  };
  const murals = (data.murals || []).filter((m) => m && m.image && m.category && !m.hidden);   // hidden: never shown
  // "Also show on" (Max, 17 Dec 2026): a photo can show on more pages than its own (alsoOn: a list of page names).
  const onPage = (m, c) => m.category === c || (Array.isArray(m.alsoOn) && m.alsoOn.includes(c));
  const cats = (site.categories || []).filter((c) => murals.some((m) => onPage(m, c)));
  // Groups (Max, 17 Dec 2026): a group such as "Canvas Paintings" gets one cover on the home page
  // and its own page with one cover per category in it (content/groups.json).
  const groups = (groupData.groups || [])
    .map((g) => ({ name: g.name, cats: (g.categories || []).filter((c) => cats.includes(c)) }))
    .filter((g) => g.name && g.cats.length);
  const groupOf = (c) => groups.find((g) => g.cats.includes(c));
  const pageGroup = groups.find((g) => slug(g.name) === document.body.dataset.category);
  const pageCat = cats.find((c) => slug(c) === document.body.dataset.category);

  // Words
  const pageName = pageCat || (pageGroup && pageGroup.name);
  document.title = pageName ? `${pageName} · ${site.name}` : site.name;
  if ($("name")) $("name").textContent = site.name;
  if ($("note")) $("note").textContent = site.note || "";
  if ($("where")) $("where").textContent = site.where || "";
  // Hide "About me" (and its menu link) until Karen writes her own words (Writing lane K1, 16 Dec 2026).
  const bio = String(site.bio || "").trim();
  if (!bio || /^PLACEHOLDER/i.test(bio)) {
    if ($("about")) $("about").hidden = true;
    document.querySelectorAll('a[href$="#about"]').forEach((a) => { a.hidden = true; });
  } else if ($("bio")) $("bio").innerHTML = bio.split(/\n\s*\n/).map((p) => `<p>${esc(p)}</p>`).join("");
  if ($("karen-photo")) $("karen-photo").src = src(site.photoOfKaren || "");
  $("year").textContent = new Date().getFullYear();

  // Contact
  const mailto = `mailto:${site.email}?subject=${encodeURIComponent("A mural for my wall")}`;
  $("email-big").href = mailto;
  $("email-big").textContent = site.email;
  const tel = String(site.phone || "").replace(/[^\d+]/g, "");
  if (tel) { $("call").href = `tel:${tel}`; $("call").textContent = site.phone; } else $("call").remove();
  for (const [id, key] of [["fb", "facebook"], ["ig", "instagram"], ["tt", "thumbtack"]]) {
    if (site[key]) $(id).href = site[key]; else $(id).remove();
  }
  // Message box (Max, 18 Dec 2026): sends through Web3Forms (free, 250 a month), which emails it to Karen.
  // Stays hidden until the key is filled in (content/site.json, web3formsKey).
  if (site.web3formsKey && $("form")) {
    const form = $("form"), note = $("form-note"), btn = form.querySelector("button");
    form.hidden = false;
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      btn.disabled = true;
      note.textContent = "Sending…";
      const fd = new FormData(form);
      fd.append("access_key", site.web3formsKey);
      const who = String(fd.get("name") || "").trim();
      fd.append("subject", who ? `Website message from ${who}` : "Website message");   // Writing lane, 18 Dec 2026
      fd.append("from_name", "karendodson.com");
      try {
        const r = await fetch("https://api.web3forms.com/submit", { method: "POST", body: fd, headers: { Accept: "application/json" } });
        const j = await r.json();
        if (!j.success) throw new Error(j.message || "not sent");
        form.reset();
        note.textContent = "Thank you. I'll get back to you soon.";
      } catch (err) {
        note.innerHTML = `Sorry, that didn't send. Your message is still in the box, so you can copy it and email me at <a href="${esc(mailto)}">${esc(site.email)}</a>.`;
      }
      btn.disabled = false;
    });
  }

  // Back bar (Max, 18 Dec 2026): on category pages the top bar slides away while you scroll down
  // through the photos and slides back as soon as you scroll up, with the back arrow in it.
  const top = document.querySelector(".top");
  const catTop = document.querySelector(".cat-top");
  if (top && catTop) {
    let lastY = window.scrollY, ticking = false;
    const update = () => {
      const y = window.scrollY;
      const past = y > catTop.offsetTop + catTop.offsetHeight;   // the page's own back link is off screen
      top.classList.toggle("show-back", past);
      if (y > lastY + 4 && y > 80) top.classList.add("tucked");
      else if (y < lastY - 4 || y <= 80) top.classList.remove("tucked");
      lastY = y;
      ticking = false;
    };
    window.addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  }

  // Google Analytics: only loads once an ID is filled in.
  if (site.googleAnalyticsId) {
    const s = document.createElement("script");
    s.async = true;
    s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(site.googleAnalyticsId)}`;
    document.head.appendChild(s);
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag("js", new Date());
    window.gtag("config", site.googleAnalyticsId);
  }

  const label = (m) => (m.title ? `<i>${esc(m.title)}</i>` : "") + `<span>${esc(m.category)}</span>`;
  const hang = $("hang");

  const coverFor = (c) => {
    const own = murals.filter((m) => m.category === c);
    return own.find((m) => m.cover) || own[0] || murals.find((m) => onPage(m, c));
  };
  const coverLink = (name, cover) => `<a class="cover" href="${root}${slug(name)}/">
        <img ${pic(cover.image, 0, "(min-width: 900px) 33vw, 50vw")} alt="" loading="lazy">
        <span class="cover-name">${esc(name)}</span></a>`;

  if (pageGroup) {
    // Group page: one cover per category in the group.
    $("cat-h").textContent = pageGroup.name;
    hang.className = "covers";
    hang.innerHTML = pageGroup.cats.map((c) => coverLink(c, coverFor(c))).join("");
    return;
  }

  if (!pageCat) {
    // Home: her top photo, on a page or not (Max, 23 Dec 2026), then one cover per category (one per group).
    const hero = murals.find((m) => m.image === site.topPhoto) || (site.topPhoto ? { image: site.topPhoto, title: "" } : murals.find((m) => m.featured) || murals[0]);
    if (hero) {
      setPic($("hero-photo"), hero.image, 0);   // always full width
      $("hero-photo").alt = hero.title || hero.category || site.name;
      tintForTitle($("hero-photo"));
    }
    const done = new Set();
    hang.innerHTML = cats.map((c) => {
      const g = groupOf(c);
      if (!g) return coverLink(c, coverFor(c));
      if (done.has(g.name)) return "";
      done.add(g.name);
      return coverLink(g.name, coverFor(g.cats[0]));
    }).join("");
    return;
  }

  // A category inside a group: its back links go to the group's page.
  const parent = groupOf(pageCat);
  if (parent) document.querySelectorAll("a.back").forEach((a) => {
    a.href = `${root}${slug(parent.name)}/`;
    a.textContent = `← ${parent.name}`;
  });

  // Category page: every photo in this category, big, one after another.
  // Every photo is its own picture (Max, 23 Dec 2026). "project" only keeps the photos of one mural
  // next to each other, where the first of them stands.
  $("cat-h").textContent = pageCat;
  const proj = (m) => String(m.project || "").trim();
  const listed = murals.filter((m) => onPage(m, pageCat));
  const shown = [...new Set(listed.flatMap((m) => (proj(m) ? listed.filter((x) => proj(x) === proj(m)) : [m])))];
  hang.innerHTML = shown.map((m, k) => {
    const i = murals.indexOf(m);
    const alt = m.title || `${pageCat}, photo ${k + 1} of ${shown.length}`;
    return `<button class="piece" type="button" data-i="${i}" aria-label="${esc(alt)}: open larger">
      <img ${pic(m.image)} alt="${esc(alt)}" loading="lazy">${m.title ? `<span class="label">${label(m)}</span>` : ""}</button>`;
  }).join("");

  // Viewer
  const viewer = $("viewer");
  const v = $("viewer-img");
  const prev = document.createElement("button");
  const next = document.createElement("button");
  prev.className = "viewer-step viewer-prev"; prev.type = "button"; prev.setAttribute("aria-label", "Previous photo"); prev.textContent = "‹";
  next.className = "viewer-step viewer-next"; next.type = "button"; next.setAttribute("aria-label", "Next photo"); next.textContent = "›";
  viewer.append(prev, next);
  let at = 0;
  const show = (k) => {                      // the arrows go through the whole page
    at = (k + shown.length) % shown.length;
    const m = shown[at];
    v.removeAttribute("srcset"); v.removeAttribute("sizes");
    v.src = src(m.image);                    // the full-size original
    v.alt = m.title || pageCat;
    // Name in italics, then the caption; a caption with no name shows on its own (Writing lane F2, 16 Dec 2026).
    const words = [m.title ? `<i>${esc(m.title)}</i>` : "", m.caption ? esc(m.caption) : ""].filter(Boolean).join(" · ");
    $("viewer-cap").innerHTML = words + (shown.length > 1 ? `<span>${at + 1} of ${shown.length}</span>` : "");
    prev.hidden = next.hidden = shown.length < 2;
  };
  hang.addEventListener("click", (e) => {
    const piece = e.target.closest(".piece");
    if (!piece) return;
    show(shown.indexOf(murals[Number(piece.dataset.i)]));
    viewer.showModal();
  });
  prev.addEventListener("click", () => show(at - 1));
  next.addEventListener("click", () => show(at + 1));
  viewer.addEventListener("keydown", (e) => {
    if (shown.length < 2) return;
    if (e.key === "ArrowLeft") show(at - 1);
    if (e.key === "ArrowRight") show(at + 1);
  });
  let x0 = null;
  v.addEventListener("touchstart", (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  v.addEventListener("touchend", (e) => {
    if (x0 === null || shown.length < 2) return;
    const dx = e.changedTouches[0].clientX - x0; x0 = null;
    if (Math.abs(dx) > 40) show(at + (dx < 0 ? 1 : -1));
  });
  $("viewer-close").addEventListener("click", () => viewer.close());
  viewer.addEventListener("click", (e) => { if (e.target === viewer) viewer.close(); });
})();
