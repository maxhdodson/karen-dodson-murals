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
  if (site.thumbtack) $("tt").href = site.thumbtack; else $("tt").remove();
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

  // Museum label: title in italic, category in small capitals.
  const label = (m) => `<i>${esc(m.title)}</i><span>${esc(m.category)}</span>`;

  // Opening: the featured mural, hung large with its label.
  const hero = murals.find((m) => m.featured) || murals[0];
  if (hero) {
    $("hero-photo").src = hero.image;
    $("hero-photo").alt = hero.title;
    $("hero-label").innerHTML = label(hero);
  }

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

  // The hang: a five-piece rhythm of sizes and places, like a salon wall.
  const board = $("hang");
  const shapes = ["wide", "", "square", "wide", "wide"];
  const renderBoard = () => {
    const shown = murals.filter((m) => active === "All" || m.category === active);
    board.innerHTML = shown.map((m, n) => {
      const i = murals.indexOf(m);
      const no = String(i + 1).padStart(2, "0");
      return `<button class="piece p${n % 5} ${shapes[n % 5]}" type="button" data-i="${i}" aria-label="${esc(m.title)}, ${esc(m.category)}: view large">
        <img src="${esc(m.image)}" alt="${esc(m.title)}" loading="lazy">
        <span class="label"><span class="no">${no}</span>${label(m)}</span></button>`;
    }).join("");
    $("count").textContent = `${shown.length} ${shown.length === 1 ? "work" : "works"}`;
  };
  renderFilters();
  renderBoard();

  // Viewer
  const viewer = $("viewer");
  board.addEventListener("click", (e) => {
    const piece = e.target.closest(".piece");
    if (!piece) return;
    const m = murals[Number(piece.dataset.i)];
    $("viewer-img").src = m.image;
    $("viewer-img").alt = m.title;
    $("viewer-cap").innerHTML = `<i>${esc(m.title)}</i>${m.caption ? ` · ${esc(m.caption)}` : ""}<span>${esc(m.category)}</span>`;
    viewer.showModal();
  });
  $("viewer-close").addEventListener("click", () => viewer.close());
  viewer.addEventListener("click", (e) => { if (e.target === viewer) viewer.close(); });
})();
