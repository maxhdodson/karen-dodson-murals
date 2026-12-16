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

  // Words
  document.title = `${site.name} Murals`;
  $("name").textContent = site.name;
  $("note").textContent = site.note || "";
  $("where").textContent = site.where || "";
  $("intro").textContent = site.intro || "";
  $("bio").innerHTML = String(site.bio || "").split(/\n\s*\n/).map((p) => `<p>${esc(p)}</p>`).join("");
  $("karen-photo").src = site.photoOfKaren || "";
  $("steps").innerHTML = (site.steps || []).map((s) => `<li><b>${esc(s.title)}</b><span>${esc(s.text)}</span></li>`).join("");
  $("quote").textContent = site.quote || "";
  $("quote-by").textContent = site.quoteBy ? `${site.quoteBy}` : "";
  if (!site.quote) document.querySelector(".quote").hidden = true;
  $("year").textContent = new Date().getFullYear();

  // Contact
  const subject = encodeURIComponent("Mural question");
  const body = encodeURIComponent("Hi Karen,\n\nI have a wall I'd love to talk about.\n\nWhere:\nRough size:\nWhat I'm picturing:\n\n(I'll attach a photo of the wall.)");
  const mailto = `mailto:${site.email}?subject=${subject}&body=${body}`;
  $("email-big").href = mailto;
  $("email-big").textContent = site.email;
  $("hero-email").href = mailto;
  const tel = String(site.phone || "").replace(/[^\d+]/g, "");
  if (tel) { $("call").href = `tel:${tel}`; $("call").textContent = `Call ${site.phone}`; } else $("call").remove();
  if (site.facebook) $("fb").href = site.facebook; else $("fb").remove();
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

  // Hero: the featured mural, full bleed.
  const hero = murals.find((m) => m.featured) || murals[0];
  if (hero) { $("hero-photo").src = hero.image; $("hero-photo").alt = hero.title; }

  // Category filter: plain words, only categories that have murals.
  const cats = (site.categories || []).filter((c) => murals.some((m) => m.category === c));
  let active = "All";
  const filters = $("filters");
  const renderFilters = () => {
    filters.innerHTML = ["All", ...cats].map((c) =>
      `<button type="button" aria-pressed="${c === active}" data-c="${esc(c)}">${esc(c)}</button>`).join("");
  };
  filters.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-c]");
    if (!b) return;
    active = b.dataset.c;
    renderFilters();
    renderBoard();
  });

  // The board: first photo leads, the rest are pinned up around it.
  const board = $("board");
  const renderBoard = () => {
    const shown = murals.filter((m) => active === "All" || m.category === active);
    board.innerHTML = shown.map((m, n) => {
      const i = murals.indexOf(m);
      return `<button class="pin taped${n === 0 ? " lead" : ""}" type="button" data-i="${i}">
        <img src="${esc(m.image)}" alt="${esc(m.title)}" loading="lazy">
        <span class="cap">${esc(m.title)}</span><span class="cat">${esc(m.category)}</span></button>`;
    }).join("");
  };
  renderFilters();
  renderBoard();

  // Viewer
  const viewer = $("viewer");
  board.addEventListener("click", (e) => {
    const pin = e.target.closest(".pin");
    if (!pin) return;
    const m = murals[Number(pin.dataset.i)];
    $("viewer-img").src = m.image;
    $("viewer-img").alt = m.title;
    $("viewer-cap").textContent = [m.title, m.caption].filter(Boolean).join(": ");
    viewer.showModal();
  });
  $("viewer-close").addEventListener("click", () => viewer.close());
  viewer.addEventListener("click", (e) => { if (e.target === viewer) viewer.close(); });
})();
