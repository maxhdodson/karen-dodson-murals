// Karen's dashboard: one-tap links, what she pays for, and a "How to cancel" page for each.
// All words on the page speak to Karen ("your email"). Everything comes from dashboard/data.json:
// Max (or Claude) adds a service there by copying a block. Public for now: names and public links only.
(async function () {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const cancelPage = document.body.dataset.page === "cancel";
  const data = await fetch(cancelPage ? "../data.json" : "data.json").then((r) => r.json());
  $("checked").textContent = cancelPage
    ? `These steps come from each company's own help page, checked on ${data.checked}. If a button looks different, the help page linked above has the newest steps. Or just call Max.`
    : `Tap a link to open that account. Cancel steps checked on ${data.checked}.`;

  if (!cancelPage) {
    $("links").innerHTML = data.links.map((l) =>
      `<a class="tile" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.name)}<span aria-hidden="true">↗</span></a>`).join("");
    $("subs-list").innerHTML = data.subscriptions.map((s) =>
      `<li><div><b>${esc(s.name)}</b><span>${esc(s.what)}</span></div>
       <a class="btn-cancel" href="cancel/?s=${encodeURIComponent(s.id)}">How to cancel</a></li>`).join("");
    return;
  }

  const s = data.subscriptions.find((x) => x.id === new URLSearchParams(location.search).get("s"));
  if (!s) { $("body").innerHTML = `<p>Choose something on <a href="../">your dashboard</a>.</p>`; return; }
  document.title = `Cancel ${s.name} · Karen Dodson Murals`;
  $("title").textContent = `How to cancel ${s.name}`;
  $("what").textContent = s.what;
  const warn = (s.warnings || []).length
    ? `<div class="warn" role="note"><b>Before you start</b><ul>${s.warnings.map((w) => `<li>${esc(w)}</li>`).join("")}</ul></div>` : "";
  const routes = s.routes.map((r) => `
    <section class="route">
      <h2>${esc(r.title)}</h2>
      <ol>${r.steps.map((t) => `<li>${esc(t)}</li>`).join("")}</ol>
      ${r.note ? `<p class="note">${esc(r.note)}</p>` : ""}
      ${r.source ? `<p class="src">From the help page <a href="${esc(r.source.url)}" target="_blank" rel="noopener">${esc(r.source.title)}</a> (updated ${esc(r.source.updated)})</p>` : ""}
    </section>`).join("");
  $("body").innerHTML = warn + routes;
})();
