// Karen Dodson Murals. Fills the page from content/site.json and content/murals.json,
// the two files Karen edits through Pages CMS.
(async function () {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const [site, data] = await Promise.all([
    fetch("content/site.json").then((r) => r.json()),
    fetch("content/murals.json").then((r) => r.json()),
  ]);
  const murals = (data.murals || []).filter((m) => m && m.image);

  // Text
  document.title = `${site.name} Murals`;
  $("name").textContent = site.name;
  $("tagline").textContent = site.tagline || "";
  $("intro").textContent = site.intro || "";
  $("bio").innerHTML = String(site.bio || "").split(/\n\s*\n/).map((p) => `<p>${esc(p)}</p>`).join("");
  $("area").textContent = site.serviceArea || "";
  $("year").textContent = new Date().getFullYear();

  // Contact
  const subject = encodeURIComponent("Mural inquiry");
  const body = encodeURIComponent("Hi Karen,\n\nI'd love to talk about a mural.\n\nRoom / wall:\nRough size:\nIdeas:\nCity:\n\nThanks!");
  const mailto = `mailto:${site.email}?subject=${subject}&body=${body}`;
  $("email-btn").href = mailto;
  $("hero-email").href = mailto;
  $("email-text").innerHTML = `<a href="${esc(mailto)}">${esc(site.email)}</a>`;
  const tel = String(site.phone || "").replace(/[^\d+]/g, "");
  if (tel) { $("call-btn").href = `tel:${tel}`; $("phone-text").innerHTML = `<a href="tel:${esc(tel)}">${esc(site.phone)}</a>`; }
  else { $("call-btn").remove(); }
  if (site.facebook) $("fb-btn").href = site.facebook; else $("fb-btn").remove();
  if (site.formspreeId) {
    const f = $("form");
    f.action = `https://formspree.io/f/${encodeURIComponent(site.formspreeId)}`;
    f.hidden = false;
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

  // Hero: the featured mural, or the first one.
  const hero = murals.find((m) => m.featured) || murals[0];
  if (hero) $("hero-figure").innerHTML = `<img class="painted" src="${esc(hero.image)}" alt="${esc(hero.title)}" fetchpriority="high">`;

  // Category filters: only categories that have murals.
  const cats = (site.categories || []).filter((c) => murals.some((m) => m.category === c));
  let active = "All";
  const filters = $("filters");
  const renderFilters = () => {
    filters.innerHTML = ["All", ...cats].map((c) =>
      `<button class="chip" type="button" aria-pressed="${c === active}" data-c="${esc(c)}">${esc(c)}</button>`).join("");
  };
  filters.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-c]");
    if (!b) return;
    active = b.dataset.c;
    renderFilters();
    renderGrid();
  });

  // Grid
  const grid = $("grid");
  const renderGrid = () => {
    const shown = murals.filter((m) => active === "All" || m.category === active);
    grid.innerHTML = shown.map((m) => {
      const i = murals.indexOf(m);
      return `<button class="card" type="button" data-i="${i}">
        <img class="painted" src="${esc(m.image)}" alt="${esc(m.title)}" loading="lazy">
        <span class="t">${esc(m.title)}</span><span class="c">${esc(m.category)}</span></button>`;
    }).join("");
  };
  renderFilters();
  renderGrid();

  // Viewer
  const viewer = $("viewer");
  grid.addEventListener("click", (e) => {
    const card = e.target.closest(".card");
    if (!card) return;
    const m = murals[Number(card.dataset.i)];
    $("viewer-img").src = m.image;
    $("viewer-img").alt = m.title;
    $("viewer-cap").textContent = [m.title, m.caption].filter(Boolean).join(": ");
    viewer.showModal();
  });
  $("viewer-close").addEventListener("click", () => viewer.close());
  viewer.addEventListener("click", (e) => { if (e.target === viewer) viewer.close(); });
})();
