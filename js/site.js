// Karen Dodson Murals. Fills the page from content/site.json and content/murals.json,
// the two files Karen edits through Pages CMS (and that the Facebook sync adds to).
// Home page: one big cover photo per category. Category pages (/<slug>/): every photo in that category.
(async function () {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const root = document.body.dataset.root || "";          // "" on the home page, "../" on a category page
  const src = (p) => (/^(https?:)?\/\//.test(p) ? p : root + p);
  const slug = (s) => String(s).toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

  const [site, data] = await Promise.all([
    fetch(root + "content/site.json").then((r) => r.json()),
    fetch(root + "content/murals.json").then((r) => r.json()),
  ]);
  const murals = (data.murals || []).filter((m) => m && m.image && m.category);
  const cats = (site.categories || []).filter((c) => murals.some((m) => m.category === c));
  const pageCat = cats.find((c) => slug(c) === document.body.dataset.category);

  // Words
  document.title = pageCat ? `${pageCat} · ${site.name}` : `${site.name} Murals`;
  if ($("name")) $("name").textContent = site.name;
  if ($("note")) $("note").textContent = site.note || "";
  if ($("where")) $("where").textContent = site.where || "";
  if ($("bio")) $("bio").innerHTML = String(site.bio || "").split(/\n\s*\n/).map((p) => `<p>${esc(p)}</p>`).join("");
  if ($("karen-photo")) $("karen-photo").src = src(site.photoOfKaren || "");
  $("year").textContent = new Date().getFullYear();

  // Contact
  const mailto = `mailto:${site.email}?subject=${encodeURIComponent("Mural")}`;
  $("email-big").href = mailto;
  $("email-big").textContent = site.email;
  const tel = String(site.phone || "").replace(/[^\d+]/g, "");
  if (tel) { $("call").href = `tel:${tel}`; $("call").textContent = site.phone; } else $("call").remove();
  for (const [id, key] of [["fb", "facebook"], ["ig", "instagram"], ["tt", "thumbtack"]]) {
    if (site[key]) $(id).href = site[key]; else $(id).remove();
  }
  if (site.formspreeId) {
    $("form").action = `https://formspree.io/f/${encodeURIComponent(site.formspreeId)}`;
    $("form").hidden = false;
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

  if (!pageCat) {
    // Home: the featured photo at the top, then one cover per category.
    const hero = murals.find((m) => m.featured) || murals[0];
    if (hero) {
      $("hero-photo").src = src(hero.image);
      $("hero-photo").alt = hero.title || hero.category;
      $("hero-label").innerHTML = label(hero);
    }
    hang.innerHTML = cats.map((c) => {
      const inCat = murals.filter((m) => m.category === c);
      const cover = inCat.find((m) => m.cover) || inCat[0];
      return `<a class="cover" href="${root}${slug(c)}/">
        <img src="${esc(src(cover.image))}" alt="${esc(c)}" loading="lazy">
        <span class="cover-name">${esc(c)}</span></a>`;
    }).join("");
    return;
  }

  // Category page: every photo in this category, big, one after another.
  $("cat-h").textContent = pageCat;
  const shown = murals.filter((m) => m.category === pageCat);
  hang.innerHTML = shown.map((m) => {
    const i = murals.indexOf(m);
    const alt = m.title || `${pageCat} mural`;
    return `<button class="piece" type="button" data-i="${i}" aria-label="${esc(alt)}: view full screen">
      <img src="${esc(src(m.image))}" alt="${esc(alt)}" loading="lazy">${m.title ? `<span class="label">${label(m)}</span>` : ""}</button>`;
  }).join("");

  // Viewer
  const viewer = $("viewer");
  hang.addEventListener("click", (e) => {
    const piece = e.target.closest(".piece");
    if (!piece) return;
    const m = murals[Number(piece.dataset.i)];
    $("viewer-img").src = src(m.image);
    $("viewer-img").alt = m.title || pageCat;
    $("viewer-cap").innerHTML = m.title ? `<i>${esc(m.title)}</i>${m.caption ? ` · ${esc(m.caption)}` : ""}` : "";
    viewer.showModal();
  });
  $("viewer-close").addEventListener("click", () => viewer.close());
  viewer.addEventListener("click", (e) => { if (e.target === viewer) viewer.close(); });
})();
