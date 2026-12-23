import config from "./config.js";
import * as E from "./engine.js";

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const SITE = new URL(config.site, location.href).href;
const still = matchMedia("(prefers-reduced-motion: reduce)");
const wait = (ms) => new Promise((r) => setTimeout(r, still.matches ? 0 : ms));
const KEY = `photo-app:${config.name || "live"}:`;
const memory = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(KEY + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(KEY + k, JSON.stringify(v)); return true; } catch { return false; } },
};
const BIN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 7h15M9.500 7V4.500h5V7M6.500 7l.9 12.500h9.200L17.500 7M10 10.500v6M14 10.500v6"/></svg>';
const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;
const niceDate = (d) => (/^\d{4}-\d\d-\d\d/.test(d || "") ? new Date(d.slice(0, 10) + "T12:00").toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }) : "");
const today = () => new Date().toLocaleDateString("en-CA");

/* ---------- Talking to the server (or, in the test copy, to this browser only) ---------- */
const CONTENT = ["murals", "inbox", "removed", "site", "groups", "images"];
const live = {
  async call(path, init = {}) {
    const r = await fetch(`${config.api}/${path}?${config.account}`, { credentials: "same-origin", cache: "no-store", ...init });
    if (!r.ok) throw Object.assign(new Error(path), { status: r.status });
    return r.json();
  },
  async load() { const r = await this.call("load"); this.user = r.user; return r; },
  head(type) { return { "content-type": type, "x-pagescms-account": this.user || "" }; },
  save(ops, keepalive) { return this.call("save", { method: "POST", headers: this.head("application/json"), body: JSON.stringify({ ops }), keepalive }); },
  async upload(blob) {                 // already in the form GitHub wants, so the server only passes it on
    const content = await new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result.split(",")[1]); f.readAsDataURL(blob); });
    return this.call("upload", { method: "POST", headers: this.head("application/json"), body: JSON.stringify({ content, encoding: "base64" }) });
  },
  async isLive(saved) {
    const r = await fetch(`${SITE}content/saved.json?t=${Date.now()}`, { cache: "no-store" });
    return r.ok && (await r.json()).saved >= saved;
  },
};
const demo = {
  async load() {
    const from = config.content || `${SITE}content/`;
    this.files = memory.get("demo", null) || Object.fromEntries(await Promise.all(CONTENT.map(async (n) => {
      const r = await fetch(`${["groups", "images"].includes(n) ? `${SITE}content/` : from}${n}.json`);
      return [n, r.ok && /json/.test(r.headers.get("content-type") || "") ? await r.text() : "{}"];
    })));
    return { files: this.files };
  },
  async save(ops) {
    if (!navigator.onLine) throw new TypeError("offline");
    const s = state(this.files, ops);
    this.files = { ...this.files, murals: JSON.stringify({ murals: s.murals }), inbox: JSON.stringify({ posts: s.posts }), removed: JSON.stringify({ photos: s.removed }), site: JSON.stringify(s.site) };
    memory.set("demo", this.files);
    await new Promise((r) => setTimeout(r, 700));
    return { files: this.files, saved: Date.now(), skipped: [] };
  },
  async upload() { return { sha: [...crypto.getRandomValues(new Uint8Array(20))].map((b) => b.toString(16).padStart(2, "0")).join("") }; },
  async isLive(saved) { return Date.now() - saved > 6000; },
};
const server = config.demo ? demo : live;

/* ---------- Her photos: what the site has, plus the changes not sent yet ---------- */
function state(files, ops) {
  const s = E.parse(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, JSON.parse(v || "{}")])));
  for (const op of ops) E.apply(s, op);
  return s;
}
let base = null, S = null, sizes = {}, groups = [];
let queue = memory.get("queue", []);
let sending = 0;                       // how many of the first changes in the queue are on their way
const undos = [];                      // [{many: [{op, back}]}] newest last; only for this visit
const cats = () => S.site.categories || [];

function rebuild() { S = state(base, queue); }
function change(op, say) {
  op.at = today();
  const back = E.undoOf(S, op);
  if (!E.apply(S, op)) return false;
  queue.push(op);
  const did = { many: [{ op, back }] };
  undos.push(did);
  kept();
  if (say) toast(say, did);
  return did;
}
/** Several changes as one: one Undo takes them all back. */
function changeAll(ops, say) {
  const many = [];
  for (const op of ops) {
    op.at = today();
    const back = E.undoOf(S, op);
    if (E.apply(S, op)) { queue.push(op); many.push({ op, back }); }
  }
  if (!many.length) return 0;
  const did = { many };
  undos.push(did); kept(); toast(say(many.length), did);
  return many.length;
}
/** Takes back one choice, also when she has made others since. False if she changed the same photo again after it: then it stays. */
function undo(did) {
  const at = undos.indexOf(did);
  if (at < 0) return false;
  const mine = new Set(did.many.map(({ op }) => op.image).filter(Boolean));
  if (undos.slice(at + 1).some((u) => u.many.some(({ op }) => mine.has(op.image)))) return false;
  undos.splice(at, 1);
  let forgot = false;
  for (const { op, back } of [...did.many].reverse()) {
    const i = queue.lastIndexOf(op);
    if (i >= sending && i >= 0) { queue.splice(i, 1); forgot = true; continue; }      // not sent yet: just forget it
    if (forgot) { rebuild(); forgot = false; }
    if (back) { back.at = op.at; E.apply(S, back); queue.push(back); }
  }
  if (forgot) rebuild();
  kept(); toast("");
  return true;
}
let quiet;
function kept() {
  const safe = memory.set("queue", queue);
  clearTimeout(quiet);
  if (queue.length) quiet = setTimeout(send, 120000);     // by itself after two quiet minutes
  if (!sending) status = queue.length ? (safe ? "waiting" : "waiting-unsafe") : status.startsWith("waiting") ? "" : status;
  drawSave();
}

let status = "", liveTimer, retryTimer;
async function send(leaving) {
  if (!queue.length || sending) return;
  clearTimeout(quiet); clearTimeout(retryTimer); clearTimeout(liveTimer);
  const ops = queue.slice(0, 500);
  sending = ops.length; status = "sending"; drawSave();
  try {
    const r = await server.save(ops, leaving === true && JSON.stringify(ops).length < 60000);
    base = { ...base, ...r.files };
    queue = queue.slice(sending); sending = 0;
    memory.set("queue", queue); memory.set("base", base);
    rebuild();
    if (r.skipped?.length) {
      const where = [...new Set(r.skipped.map((x) => ops.find((o) => o.image === x.image && o.cat)?.cat).filter(Boolean))].join(", ");
      toast(`${plural(r.skipped.length, "change")} didn't save${where ? ` (${where})` : ""}. Please make ${r.skipped.length === 1 ? "it" : "them"} again.`);
    }
    status = "sent";
    if (r.saved) watch(r.saved, Date.now());
    else setTimeout(() => { if (status === "sent") { status = ""; drawSave(); } }, 12000);      // it had already arrived, only the answer got lost
    if (queue.length) kept(); else drawSave();
    if (queue.length && ops.length === 500) send();        // a big batch: the rest goes right after
  } catch (e) {
    sending = 0;
    status = e.status === 401 ? "signed-out" : e.status === 403 ? "no-access" : e.status ? "trouble" : "no-signal";
    if (e.status !== 401 && e.status !== 403) retryTimer = setTimeout(send, 60000);
    drawSave();
  }
}
function watch(saved, from) {
  liveTimer = setTimeout(async () => {
    const on = await server.isLive(saved).catch(() => false);
    if (!on && Date.now() - from < 15 * 60000) return watch(saved, from);
    if (status !== "sent") return;
    status = on ? "live" : "slow"; drawSave();
    if (on) setTimeout(() => { if (status === "live") { status = ""; drawSave(); } }, 12000);
  }, 5000);
}
addEventListener("online", () => send());
addEventListener("storage", (e) => { if (e.key === KEY + "queue" && !sending && base) { queue = memory.get("queue", []); rebuild(); kept(); } });
document.addEventListener("visibilitychange", () => {
  if (document.hidden) send(true);
  else if (base && Date.now() - loadedAt > 300000) load().catch(() => {});
});

let firstSave = 0;                     // the first change ever: the bar explains itself until her next choice
function drawSave() {
  const el = $("#save"), n = queue.length, go = '<button class="btn" data-send>Put on my site</button>';
  if (status === "waiting" && !memory.get("hint-save", false)) { memory.set("hint-save", true); firstSave = n; }
  const say = {
    waiting: [`<span>${firstSave === n ? "Press this when you're done. If you forget, it goes up by itself." : `${plural(n, "change")} not on your site yet`}</span>${go}`],
    "waiting-unsafe": [`<span>${n === 1 ? "1 change isn't" : `${n} changes aren't`} on your website yet. Press “Put on my site” before you close this.</span>${go}`],
    sending: ["<span>Saving…</span>"],
    sent: ["<span>Saved. Your website will show it in a minute or two.</span>"],
    live: ["<span>Your changes are on your website now.</span>", "good"],
    slow: ["<span>Saved. Your website is taking longer than usual to update. You don't have to do anything.</span>"],
    "no-signal": ["<span>No signal. Your choices are safe on this device and will go up when you're back online.</span>", "bad"],
    trouble: ['<span>That didn\'t save. Your choices are safe on this device.</span><button class="btn" data-send>Try again</button>', "bad"],
    "signed-out": [`<span>Please sign in again. Your choices are safe on this device.</span><a class="btn" href="${esc(config.signIn)}">Sign in</a>`, "bad"],
    "no-access": ["<span>This Google account can't change the website. Please ask Max.</span>", "bad"],
  }[status];
  el.hidden = !say;
  el.className = `save ${say?.[1] || ""}`;
  el.innerHTML = say?.[0] || "";
}
$("#save").addEventListener("click", (e) => { if (e.target.closest("[data-send]")) send(); });

let toastTimer;
const CHANGED = "You changed that photo again after that, so it stays as it is.";
function toast(text, did) {
  const t = $("#toast");
  clearTimeout(toastTimer);
  t.classList.toggle("on", !!text);
  if (!text) return;
  t.innerHTML = `<span>${esc(text)}</span>${did ? "<button>Undo</button>" : ""}`;
  if (did) $("button", t).onclick = () => { if (undo(did)) show(true); else toast(CHANGED); };
  toastTimer = setTimeout(() => t.classList.remove("on"), 7000);
}

/* ---------- Pictures ---------- */
const mine = memory.get("mine", {});       // small copies of photos added on this device, until the site has them
function url(image) {
  const web = sizes[image]?.web;
  return mine[image] || SITE + (web?.length ? web[0][0] : image);
}
const broken = new Set();                  // photos whose file is nowhere: never shown as an empty card
const pic = (image, extra = "") => `<img src="${esc(url(image))}" data-image="${esc(image)}" alt="" ${extra}>`;
document.addEventListener("error", (e) => {                 // not on the website yet: take it from where it's stored
  const img = e.target, image = img.dataset?.image;
  if (img.tagName !== "IMG" || !image) return;
  if (!img.dataset.again && config.raw) { img.dataset.again = 1; img.src = config.raw + image; return; }
  nowhere(image).then((gone) => {
    if (gone) { broken.add(image); const b = img.closest(".card, .grid button"); if (b) show(true); return; }
    setTimeout(() => { if (img.isConnected) { delete img.dataset.again; img.src = url(image); } }, 4000);       // bad signal: try again
  });
}, true);
/** True only if the website and the store both answer that they don't have the file (not when there's no signal). */
async function nowhere(image) {
  const missing = async (u) => { try { const r = await fetch(u, { method: "HEAD", cache: "no-store" }); return r.status === 404 || (r.ok && !/^image/.test(r.headers.get("content-type") || "")); } catch { return false; } };
  return !mine[image] && await missing(SITE + image) && (!config.raw || await missing(config.raw + image));
}

/* ---------- Three short hints, each shown once ---------- */
function hint(name, text) {
  if (memory.get("hint-" + name, false) || $("#hint")) return;
  memory.set("hint-" + name, true);
  view.insertAdjacentHTML("beforebegin", `<p class="hint" id="hint" data-name="${name}"><span>${text}</span><button class="btn">OK</button></p>`);
  $("#hint button").onclick = () => $("#hint").remove();
}

async function shrink(file) {
  const im = new Image(), from = URL.createObjectURL(file);        // an <img> reads iPhone photos (HEIC too) the right way up
  im.src = from;
  try { await im.decode(); } finally { URL.revokeObjectURL(from); }
  const { naturalWidth: w, naturalHeight: h } = im;
  const draw = (edge) => {
    const k = Math.min(1, edge / Math.max(w, h));
    const c = Object.assign(document.createElement("canvas"), { width: Math.round(w * k), height: Math.round(h * k) });
    c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
    return c;
  };
  return { blob: await new Promise((r) => draw(2000).toBlob(r, "image/jpeg", .86)), small: draw(700).toDataURL("image/jpeg", .7) };
}
async function addFile(file) {
  const { blob, small } = await shrink(file);
  const { sha } = await server.upload(blob);
  const image = `images/uploads/${today().replace(/-/g, "")}-${sha.slice(0, 10)}.jpg`;
  mine[image] = small;
  if (!memory.set("mine", mine)) { for (const k of Object.keys(mine)) if (k !== image) delete mine[k]; memory.set("mine", mine); }
  return { image, sha };
}

/* ---------- Sheets ---------- */
const sheet = $("#sheet");
let closed = null;
function openSheet(html, onClose) {
  if (sheet.open) sheet.close();
  sheet.innerHTML = html; closed = onClose || null; sheet.showModal();
  sheet.querySelectorAll(".close").forEach((b) => { b.onclick = () => sheet.close(); });
}
sheet.addEventListener("close", () => { if (sheet.open) return; const f = closed; closed = null; f?.(); });   // open again already: a newer sheet
sheet.addEventListener("click", (e) => { if (e.target === sheet) sheet.close(); });

const mark = (n) => (n > E.LIMIT ? `<span class="mark" role="img" aria-label="Over ${E.LIMIT} photos">${n}</span>` : "");
/** Big page buttons. `each` adds a button on top that resolves to true. Resolves to the page she picked, or null if she closed it. `first` = [[page, why]] goes on top. */
function pickPage(image, title, first = [], leaveOut = [], each = "") {
  return new Promise((done) => {
    const used = memory.get("used", []);
    const why = Object.fromEntries([...first].reverse());
    const top = [...new Set([...first.map(([c]) => c), ...used.slice(0, 3)])].filter((c) => cats().includes(c) && !leaveOut.includes(c));
    const rest = cats().filter((c) => !top.includes(c) && !leaveOut.includes(c)).sort((a, b) => a.localeCompare(b));
    const btn = (c, big) => {
      const n = E.count(S, c);
      return `<button class="cat ${big ? "first" : ""}" data-c="${esc(c)}">${esc(c)}<small>${big ? why[c] || "The last page you used" : n ? plural(n, "photo") : "No photos yet"}</small>${mark(n)}</button>`;
    };
    openSheet(`<header>${pic(image)}<h2>${esc(title)}</h2><button class="close" aria-label="Close">×</button></header>
      <div class="body"><div class="cats">${each ? `<button class="cat first" data-each>${esc(each)}</button>` : ""}${top.map((c, i) => btn(c, i === 0 && !each)).join("")}${rest.map((c) => btn(c)).join("")}</div></div>`, () => done(null));
    sheet.querySelectorAll(".cat").forEach((b) => {
      b.onclick = () => {
        if ("each" in b.dataset) { closed = null; sheet.close(); return done(true); }
        memory.set("used", [b.dataset.c, ...used.filter((c) => c !== b.dataset.c)].slice(0, 6));
        closed = null; sheet.close(); done(b.dataset.c);
      };
    });
    $(".cat", sheet)?.focus();
  });
}

/* ---------- The swiping, used by both screens ---------- */
let keys = null;                                           // what the arrow keys do on this screen
/** peek() gives the next photos, the first one on top. yes/no(image) return true once decided, false to put the card
    back. step() takes one choice back and says which side it left on. drawn() updates the words; end() when none are left. */
function swiper(el, { words, peek, yes, no, step, drawn, end }) {
  const pile = $(".pile", el);
  let busy = false, card = null, x = 0;
  const make = (image, cls) => {
    const d = document.createElement("div");
    d.className = `card ${cls}`; d.dataset.image = image;
    d.innerHTML = `<figure class="coming">${pic(image, 'draggable="false"')}<span class="soon">Getting your photo…</span><span class="wash"></span><span class="stamp yes">${words.yes}</span><span class="stamp no">${words.no}</span></figure>`;
    const img = $("img", d), here = () => { if (img.naturalWidth) { $("figure", d).classList.remove("coming"); ready(); } };
    img.addEventListener("load", here); if (img.complete) here();
    return d;
  };
  const ready = () => {                                      // Keep and the other one look ready only when she can see the photo
    const no = !card || !!$(".coming", card);
    el.querySelectorAll(".choice").forEach((b) => { b.classList.toggle("not-yet", no); b.setAttribute("aria-disabled", no); });
  };
  const place = (dx, dy = 0) => {
    x = dx;
    card.style.transform = still.matches ? `translateX(${dx * .4}px)` : `translate(${dx}px, ${dy * .35}px) rotate(${dx / 22}deg)`;
    const k = Math.min(1, Math.abs(dx) / 110);
    $(".stamp.yes", card).style.opacity = dx > 0 ? k : 0; $(".stamp.no", card).style.opacity = dx < 0 ? k : 0;
    const w = $(".wash", card); w.style.background = dx > 0 ? "var(--yes)" : "var(--no)"; w.style.opacity = k * .22;
    const n = $(".next", pile); if (n) { n.style.transform = `scale(${.94 + k * .06}) translateY(${10 - k * 10}px)`; n.style.opacity = .55 + k * .45; }
  };
  const ease = () => { card.className = "card top ease"; };
  const deal = (from = 0) => {
    const [a, b, ...more] = peek();
    const old = $(".next", pile);
    pile.replaceChildren(); card = null;
    if (!a) return false;
    if (b) pile.append(make(b, "next"));
    if (old?.dataset.image === a) { old.className = "card top"; old.style.cssText = ""; card = old; } else card = make(a, "top");
    pile.append(card); ready();
    if (from) { place(from); card.offsetWidth; ease(); place(0); }
    for (const m of more) new Image().src = url(m);        // the next ones are ready before she gets to them
    return true;
  };
  const decide = async (dir) => {
    if (busy || !card || $(".coming", card)) { if (card && !busy) { ease(); place(0); } return; }      // she never decides on a photo she can't see
    busy = true;
    const image = card.dataset.image;
    ease(); place(dir > 0 ? Math.max(x, 120) : Math.min(x, -120));
    if (!(await (dir > 0 ? yes : no)(image))) { ease(); place(0); busy = false; return; }
    card.className = "card top fly";
    if ($("#hint")?.dataset.name === "swipe") { $("#hint").remove(); }       // she has got it
    if (still.matches) card.style.opacity = 0; else place(dir * (innerWidth * .6 + card.offsetWidth / 2));
    await wait(260);
    busy = false; x = 0;
    if (!pile.isConnected) return;
    if (deal()) drawn(); else { keys = null; end(); }
  };
  const goBack = () => { if (busy) return; const dir = step(); if (dir) { deal(dir * innerWidth * .7); drawn(); } };

  let start = null;
  pile.addEventListener("pointerdown", (e) => {
    if (busy || !card || e.button || start) return;
    start = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId };
    pile.setPointerCapture(e.pointerId); card.className = "card top";
  });
  pile.addEventListener("pointermove", (e) => { if (start?.id === e.pointerId) place(e.clientX - start.x, e.clientY - start.y); });
  const up = (e) => {
    if (start?.id !== e.pointerId) return;
    const dx = e.clientX - start.x, speed = Math.abs(dx) / Math.max(1, performance.now() - start.t);
    start = null;
    const far = Math.abs(dx) > Math.min(110, innerWidth * .27) || (speed > .55 && Math.abs(dx) > 30);
    if (e.type === "pointerup" && far) decide(Math.sign(dx)); else { ease(); place(0); }
  };
  pile.addEventListener("pointerup", up); pile.addEventListener("pointercancel", up);
  $(".choice.no", el).onclick = () => decide(-1);
  $(".choice.yes", el).onclick = () => decide(1);
  $(".undo", el).onclick = goBack;
  keys = (e) => {
    if (e.repeat) return;
    if (e.key === "ArrowRight") decide(1); else if (e.key === "ArrowLeft") decide(-1);
    else if (e.key === "Backspace" || (e.key.toLowerCase() === "z" && (e.ctrlKey || e.metaKey))) goBack(); else return;
    e.preventDefault();
  };
  if (deal()) drawn();
}
addEventListener("keydown", (e) => { if (keys && !sheet.open && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName)) keys(e); });
const swipeHtml = (top, words) => `<section class="swipe"><div class="swipe-top">${top}</div><div class="pile"></div><p class="about-card grey"></p>
  <div class="choices"><button class="choice no"><kbd aria-hidden="true">←</kbd><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>${words.no}</button>
  <button class="undo"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5L4 9l4 4M4 9h10a5.5 5.5 0 0 1 0 11h-3"/></svg>Undo</button>
  <button class="choice yes"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.500 4.500L19 7"/></svg>${words.yes}<kbd aria-hidden="true">→</kbd></button></div></section>`;

/* ---------- Screens ---------- */
const view = $("#view");
const later = memory.get("later", []);                     // photos she put off, on this device
let order = "new";                                         // which new photos come first: new, old, fresh, later or a year
const sorted = [];                                         // [{dir, did}] her choices on this screen, for its Undo
let lastPage = null;                                       // {post, cat}
const screens = {
  new() {
    const list = () => {
      const day = (p) => p.post.posted || "", year = /^\d{4}$/.test(order);
      let w = E.waiting(S).filter((p) => !broken.has(p.image));
      if (year) w = w.filter((p) => day(p).startsWith(order));
      if (order === "later") return w.filter((p) => later.includes(p.image));
      if (order === "fresh") return w.filter((p) => !later.includes(p.image));
      if (order === "old") w = w.map((p, i) => [p, i]).sort(([a, i], [b, j]) => day(a).localeCompare(day(b)) || i - j).map(([p]) => p);
      return [...w.filter((p) => !later.includes(p.image)), ...later.map((i) => w.find((p) => p.image === i)).filter(Boolean)];
    };
    const step = () => {
      const last = sorted.pop();
      if (!last) return 0;
      if (undo(last.did)) return last.dir;
      toast(CHANGED); $(".undo", view)?.toggleAttribute("disabled", !sorted.length);
      return 0;
    };
    if (!list().length && order !== "new") order = "new";
    if (!list().length) {
      const n = E.putBackable(S).length;
      view.innerHTML = `<div class="empty"><h1>All your new photos are sorted</h1><p class="grey">New Instagram posts show up here the next morning.</p><div class="row"><a class="btn" href="#site">See my website</a>${sorted.length ? '<button class="btn quiet" data-undo>Undo the last one</button>' : ""}</div>${n ? `<a class="link" href="#removed">Removed photos (${n})</a>` : ""}</div>`;
      const b = $("[data-undo]", view); if (b) b.onclick = () => { step(); show(true); };
      return;
    }
    const words = { yes: "Keep", no: "Don't use" };
    view.innerHTML = swipeHtml('<div><h1>New photos</h1><p class="grey" id="left"></p></div><select id="order" aria-label="Which photos first"></select>', words);
    let before = null;                                       // the mural of the last photo she decided on
    const options = () => {
      const w = E.waiting(S).filter((p) => !broken.has(p.image)), years = {}, put = w.filter((p) => later.includes(p.image)).length;
      for (const p of w) { const y = (p.post.posted || "").slice(0, 4); if (y) years[y] = (years[y] || 0) + 1; }
      const o = [["new", "Newest first"], ["old", "Oldest first"], ...Object.keys(years).sort().reverse().map((y) => [y, `${y} (${years[y]})`]),
        ...(put ? [["fresh", "Not looked at yet"], ["later", `Saved for later (${put})`]] : [])];
      $("#order").innerHTML = o.map(([v, t]) => `<option value="${v}" ${v === order ? "selected" : ""}>${t}</option>`).join("");
    };
    $("#order").onchange = (e) => { order = e.target.value; show(true); };
    swiper(view, {
      words, step, end: () => show(true), peek: () => list().slice(0, 5).map((p) => p.image),
      async yes(image) {
        const p = list().find((q) => q.image === image), id = E.postId(image), first = [];
        if (id && lastPage?.post === id) first.push([lastPage.cat, "Same page as the last photo"]);
        const kin = id && S.murals.find((m) => !m.hidden && E.postId(m.image) === id);
        if (kin) first.push([kin.category, "The rest of this post is here"]);
        if (p?.post.suggested) first.push([p.post.suggested, "A guess from your hashtag"]);
        const cat = await pickPage(image, "Which page?", first);
        if (!cat) return false;
        lastPage = { post: id, cat };
        sorted.push({ dir: 1, did: change({ t: "keep", image, cat }) }); before = id;
        return true;
      },
      async no(image) { sorted.push({ dir: -1, did: change({ t: "no", image }) }); before = E.postId(image); return true; },
      drawn() {
        const all = list(), p = all[0], day = niceDate(p.post.posted);
        const same = before && before === E.postId(p.image);
        $("#left").textContent = `${all.length} to sort`; options();
        $(".about-card", view).innerHTML = `<span>${same ? "Same post as the last photo" : `From your post${day ? ` of ${day}` : ""}`}${same ? ` · ${p.of} left` : p.of > 1 ? ` · ${plural(p.of, "photo")}` : ""}</span><button class="link" id="later">Later</button>`;
        $("#later").onclick = () => { const i = later.indexOf(p.image); if (i >= 0) later.splice(i, 1); later.push(p.image); memory.set("later", later.filter((x) => E.find(S, x)?.where === "posts")); show(true); };
        $(".undo", view).disabled = !sorted.length;
      },
    });
  },

  tidy(slug) {
    const cat = cats().find((c) => E.slug(c) === slug);
    const pile = cat ? E.photosOn(S, cat).map((m) => m.image) : [];
    if (!pile.length) return go(cat ? `site/${slug}` : "site");
    document.body.classList.add("tidy");
    const words = { yes: "Keep", no: "Take off" }, done = [];
    const step = () => { if (!done.length) return 0; const d = done.pop(); if (d.did) undo(d.did); return d.dir; };
    const finish = () => {
      const n = E.count(S, cat), off = done.filter((d) => d.dir < 0).length, over = n > E.LIMIT;
      view.innerHTML = `<div class="empty"><h1>${over ? `Still ${n - E.LIMIT} too many` : "This page is done"}</h1>
        <p class="grey">${esc(cat)} has ${plural(n, "photo")} now. ${off ? `You took off ${off}.` : "You kept them all."}</p>
        <div class="row">${over ? '<button class="btn" data-again>Go through them again</button>' : ""}<a class="btn ${over ? "quiet" : ""}" href="#site/${slug}">Back to the page</a><button class="btn quiet" data-undo>Undo the last one</button></div></div>`;
      const again = $("[data-again]", view); if (again) again.onclick = () => show(true);
      $("[data-undo]", view).onclick = () => { step(); draw(); };
    };
    const draw = () => {
      view.innerHTML = swipeHtml(`<div><h1>${esc(cat)}</h1><p class="grey" id="left"></p></div><a class="btn quiet" href="#site/${slug}">Done</a>`, words);
      swiper(view, {
        words, step, end: finish, peek: () => pile.slice(done.length, done.length + 5),
        async yes() { done.push({ dir: 1 }); return true; },
        async no(image) { done.push({ dir: -1, did: change({ t: "off", image, cat }) }); return true; },
        drawn() {
          const n = E.count(S, cat), at = E.find(S, pile[done.length]);
          $("#left").innerHTML = n > E.LIMIT ? `${n} photos, ${n - E.LIMIT} too many` : plural(n, "photo");
          const also = at?.where === "murals" ? E.pagesOf(at.rec).filter((c) => c !== cat) : [];
          $(".about-card", view).textContent = `${done.length + 1} of ${pile.length}${also.length ? ` · Also on ${also.join(", ")}` : ""}`;
          $(".undo", view).disabled = !done.length;
        },
      });
    };
    draw();
  },

  site(slug, keepPlace) { drawSite(slug, keepPlace); },

  more() {
    const n = E.putBackable(S).length;
    const row = (href, name, what) => `<li><a href="${href}"><div><b>${name}</b><span>${what}</span></div></a></li>`;
    view.innerHTML = `<div class="page"><h1>More</h1><ul class="menu">
      ${row("#add", "Add a photo", "From this phone or computer")}
      ${row("#removed", "Removed photos", n ? `${plural(n, "photo")} you can put back` : "Nothing here yet")}
      ${row("#home", "Main photo", "The big one at the top of your home page")}
      ${row("#covers", "Page pictures", "The picture for each page on your home page")}
      ${row("#about", "About me and contact", "Your words, email, phone and links")}</ul>
      <p class="small-link"><a class="link" href="${esc(config.old)}">Open the old editor</a></p></div>`;
  },

  removed(slug = "") {
    const every = E.putBackable(S).filter((r) => !broken.has(r.image)), before = every.filter((r) => r.from === "before");
    const now0 = slug === "before" && before.length ? "before" : "";
    const all = now0 ? before : every.filter((r) => r.from !== "before");
    const pages = cats().filter((c) => all.some((r) => r.category === c)), none = all.some((r) => !pages.includes(r.category));
    const now = now0 || pages.find((c) => E.slug(c) === slug) || (slug === "no-page" ? "none" : "");
    const list = all.filter((r) => !now || now === "before" || (now === "none" ? !pages.includes(r.category) : r.category === now));
    const chip = (s, name, on) => `<button data-s="${s}" aria-pressed="${!!on}">${esc(name)}</button>`;
    view.innerHTML = `<div class="page"><a class="back" href="#more">← More</a><h1>Removed photos</h1><p class="grey">${every.length ? "Nothing is deleted. Tap a photo to put it back, or choose several." : "When you take a photo off, it comes here. Nothing is deleted."}</p>
      ${every.length ? `<div class="chips">${chip("", "All", !now)}${before.length ? chip("before", `You left these out before (${before.length})`, now === "before") : ""}${now0 ? "" : pages.map((c) => chip(E.slug(c), c, c === now)).join("")}${!now0 && none ? chip("no-page", "Others", now === "none") : ""}</div>
      <p class="several"><button class="btn quiet" data-several>Choose several</button></p>` : ""}
      <div class="grid"></div><p class="center"><button class="btn quiet" hidden>Show more</button></p></div>
      <div class="picked" hidden><span role="status"></span><button class="btn quiet" data-all>Choose all ${list.length}</button><button class="btn" data-back>Put back</button></div>`;
    const images = list.map((r) => r.image), chosen = new Set(), bar = $(".picked", view), grid = $(".grid", view);
    let several = false;
    const mark = () => {
      grid.querySelectorAll("button").forEach((b) => (several ? b.setAttribute("aria-pressed", chosen.has(b.dataset.i)) : b.removeAttribute("aria-pressed")));
      bar.hidden = !several; $("span", bar).textContent = chosen.size ? `${chosen.size} chosen` : "Tap the photos you want";
      $("[data-all]", bar).textContent = chosen.size === images.length ? "Choose none" : `Choose all ${images.length}`;
      $("[data-back]", bar).disabled = !chosen.size;
      const b = $("[data-several]", view); if (b) b.textContent = several ? "Cancel" : "Choose several";
    };
    if (list.length) $("[data-several]", view).onclick = () => { several = !several; chosen.clear(); mark(); };
    $("[data-all]", bar).onclick = () => { const all = chosen.size === images.length; chosen.clear(); if (!all) images.forEach((i) => chosen.add(i)); mark(); };
    $("[data-back]", bar).onclick = async () => {
      const page = Object.fromEntries(list.filter((r) => pages.includes(r.category)).map((r) => [r.image, r.category]));
      const mine = images.filter((i) => chosen.has(i)), known = mine.filter((i) => page[i]), was = new Set(known.map((i) => page[i]));
      const cat = await pickPage(mine[0], `Put ${plural(mine.length, "photo")} back on which page?`, was.size === 1 && known.length === mine.length ? [[[...was][0], now0 ? "With the rest of its post" : "The page they were on"]] : [], [],
        was.size > 1 || (known.length && known.length < mine.length) ? `${now0 ? "Each with the rest of its post" : "The page each one was on"}${known.length < mine.length ? ` (we know it for ${known.length} of ${mine.length})` : ""}` : "");
      if (!cat) return;
      const ops = (cat === true ? known : mine).map((image) => ({ t: "keep", image, cat: cat === true ? page[image] : cat }));
      if (changeAll(ops.reverse(), (n) => (cat === true && n < mine.length ? `${n === 1 ? "1 photo is" : `${n} photos are`} back. The other ${mine.length - n} still need a page.` : `${plural(n, "photo")} back${cat === true ? "" : ` on ${cat}`}`))) show(true);
    };
    view.querySelectorAll(".chips button").forEach((b) => { b.onclick = () => go(b.dataset.s ? `removed/${b.dataset.s}` : "removed"); });
    fill(grid, $(".center button", view), images, async (image) => {
      if (several) { if (!chosen.delete(image)) chosen.add(image); return mark(); }
      const was = all.find((r) => r.image === image).category;
      const cat = await pickPage(image, "Put it back on which page?", cats().includes(was) ? [[was, now0 ? "With the rest of its post" : "The page it was on"]] : []);
      if (cat && change({ t: "keep", image, cat }, `Back on ${cat}`)) show(true);
    }, null, () => several && mark());
  },

  home() {
    const on = S.murals.filter((m) => !m.hidden), top = E.topPhoto(S), images = [...new Set([top, ...on.map((m) => m.image)])].filter(Boolean);
    chooser("Main photo", "Tap the photo you want at the top of your home page.", images, top,
      (image) => change({ t: "home", image }, "That's your main photo now"));
  },
  covers(slug) {
    const cat = cats().find((c) => E.slug(c) === slug);
    const own = (c) => E.photosOn(S, c).filter((m) => m.category === c);
    if (!cat) {
      view.innerHTML = `<div class="page"><a class="back" href="#more">← More</a><h1>Page pictures</h1><p class="grey">Which page?</p><ul class="menu">${cats().filter((c) => own(c).length).map((c) => `<li><a href="#covers/${E.slug(c)}"><b>${esc(c)}</b></a></li>`).join("")}</ul></div>`;
      return;
    }
    const list = own(cat);
    chooser(cat, "Tap the photo you want for this page on your home page.", list.map((m) => m.image), (list.find((m) => m.cover) || list[0])?.image,
      (image) => change({ t: "cover", image, cat }, `That's the picture for ${cat} now`), "covers", "Page pictures");
  },

  add() {
    view.innerHTML = `<div class="page"><a class="back" href="#more">← More</a><h1>Add a photo</h1><p class="grey">Pick one photo or several. Then you choose a page for each.</p>
      <div class="center" style="justify-content:flex-start"><label class="btn">Choose photos<input type="file" accept="image/*" multiple hidden></label></div><p id="adding" role="status" style="margin-top:1rem"></p></div>`;
    $("input", view).onchange = async (e) => {
      const files = [...e.target.files], say = $("#adding"); let n = 0, bad = 0;
      for (const [i, f] of files.entries()) {
        say.textContent = `Getting photo ${i + 1} of ${files.length} ready…`;
        try {
          const { image, sha } = await addFile(f);
          const cat = await pickPage(image, "Which page?");
          if (cat && change({ t: "add", image, cat, sha })) n++;
        } catch { bad++; }
      }
      say.textContent = [n && `${plural(n, "photo")} added.`, bad && `${plural(bad, "photo")} didn't go up. Check your signal and try again.`].filter(Boolean).join(" ");
      if (n) send();
    };
  },

  about() {
    const f = [["note", "Short line under my name"], ["where", "My town and state"], ["bio", "About me"], ["email", "Email", "email"], ["phone", "Phone", "tel"],
      ["facebook", "Link to my Facebook page"], ["instagram", "Link to my Instagram"], ["thumbtack", "Link to my Thumbtack page"]];
    view.innerHTML = `<div class="page"><a class="back" href="#more">← More</a><h1>About me and contact</h1><form class="form" novalidate>
      <div class="me">${S.site.photoOfKaren ? pic(S.site.photoOfKaren) : ""}<label class="btn quiet">Change my photo<input type="file" accept="image/*" hidden></label></div>
      ${f.map(([k, name, type]) => `<label>${name}${k === "bio" ? `<textarea name="bio">${esc(S.site.bio)}</textarea>` : `<input name="${k}" type="${type || "text"}" value="${esc(S.site[k])}">`}</label>`).join("")}
      <button class="btn">Save</button></form></div>`;
    $("input[type=file]", view).onchange = async (e) => {
      try {
        const { image, sha } = await addFile(e.target.files[0]);
        change({ t: "site", set: { photoOfKaren: image }, sha }, "That's your photo now");
        $(".me img", view)?.setAttribute("src", url(image)); send();
      } catch { toast("That photo didn't go up. Check your signal and try again."); }
    };
    $("form", view).onsubmit = (e) => {
      e.preventDefault();
      const set = {};
      for (const [k] of f) { const v = $(`[name=${k}]`, view).value.trim(); if (v !== String(S.site[k] ?? "").trim()) set[k] = v; }
      if (!Object.keys(set).length) return toast("Nothing changed");
      if (E.problem({ t: "site", set }, [])) return toast("Please copy the whole link, starting with https://");
      change({ t: "site", set }); send();
    };
  },
};

function fill(grid, more, images, tap, now, added) {
  let shown = 0;
  const next = () => {
    grid.insertAdjacentHTML("beforeend", images.slice(shown, shown + 60).map((i, k) => `<button data-i="${esc(i)}" ${i === now ? 'class="on-now" data-now="Now"' : ""} aria-label="Photo ${shown + k + 1}${i === now ? ", the one you have now" : ""}">${pic(i, 'loading="lazy"')}</button>`).join(""));
    shown += 60; more.hidden = shown >= images.length; added?.();
  };
  more.onclick = next; next();
  grid.onclick = (e) => { const b = e.target.closest("button"); if (b) tap(b.dataset.i); };
}
function chooser(title, text, images, now, tap, up = "more", upName = "More") {
  view.innerHTML = `<div class="page"><a class="back" href="#${up}">← ${upName}</a><h1>${esc(title)}</h1><p class="grey" style="margin-bottom:1rem">${text}</p><div class="grid"></div><p class="center"><button class="btn quiet" hidden>Show more</button></p></div>`;
  fill($(".grid", view), $(".center button", view), images, (i) => { if (tap(i)) show(true); }, now);
}

/* ---------- My website: the site's own pages and code, fed with her newest choices ---------- */
const pages = {};
async function pageHtml(slug) {
  const get = async (p) => (pages[p] ??= await fetch(SITE + p, { cache: "no-cache" }).then((r) => (r.ok ? r.text() : "")));
  if (!slug) return get("");
  const own = `data-category="${slug}"`;
  let html = await get(`${slug}/`);
  if (html.includes(own)) return html;
  for (const c of cats()) {                                // a page that isn't on the website yet: borrow another page's shell
    html = await get(`${E.slug(c)}/`);
    if (/data-category="[^"]+"/.test(html)) return html.replace(/data-category="[^"]+"/, own);
  }
  return "";
}
const FRAME_CSS = `
  .bin{position:absolute;top:10px;right:10px;z-index:3;width:48px;height:48px;display:grid;place-items:center;border-radius:50%;background:rgba(28,27,25,.78);color:#fff;border:0;padding:0;cursor:pointer}
  .bin:hover{background:#8c4038}.bin:focus-visible{outline:2px solid #fff;outline-offset:2px}.bin svg{width:23px;height:23px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
  body .piece{cursor:pointer}
  .pw{position:relative;min-width:0}body .pw .piece{width:100%}.pw.gone{opacity:0;transform:scale(.92);transition:opacity .22s,transform .22s}
  @media (max-width:899px){.pw .bin{right:calc(10px - var(--gut))}}
  body .cover{position:relative}.alert{position:absolute;top:-9px;right:-9px;z-index:3;min-width:32px;height:32px;padding:0 8px;border-radius:99px;display:grid;place-items:center;background:#c4281f;color:#fff;font:600 15px/1 "Instrument Sans",sans-serif;box-shadow:0 0 0 3px #fbfaf7}
  .swap{position:absolute;right:12px;bottom:12px;z-index:3;min-height:46px;padding:0 18px;border:0;border-radius:99px;background:rgba(28,27,25,.8);color:#fff;font:500 15px "Instrument Sans",sans-serif;cursor:pointer}
  .about-photo{position:relative}`;
let drawing = 0;
async function drawSite(slug = "", keepPlace) {
  const turn = ++drawing;
  const cat = cats().find((c) => E.slug(c) === slug), n = cat ? E.count(S, cat) : 0;
  const old = $(".site iframe", view), y = keepPlace && old ? old.contentWindow.scrollY : 0;
  if (cat && !n) {
    view.innerHTML = `<div class="empty"><h1>${esc(cat)}</h1><p class="grey">No photos on this page yet. It shows on your website once you add one.</p><div class="row"><a class="btn" href="#new">Sort new photos</a><a class="btn quiet" href="#site">My website</a></div></div>`;
    return;
  }
  const html = await pageHtml(slug).catch(() => "");
  if (turn !== drawing) return;
  if (!html) {
    view.innerHTML = '<div class="empty"><h1>Your website didn\'t load</h1><p class="grey">Check your signal and try again.</p><button class="btn">Try again</button></div>';
    $("button", view).onclick = () => show(true); return;
  }
  const shown = S.murals.filter((m) => m && m.image && m.category && !m.hidden);
  const { googleAnalyticsId, web3formsKey, ...site } = S.site;          // no visitor counting, and the message box can't send
  const give = { "site.json": { ...site, web3formsKey: web3formsKey && "off" }, "murals.json": { murals: shown }, "images.json": sizes, "groups.json": { groups } };
  const inject = `<base href="${esc(SITE + (slug ? slug + "/" : ""))}"><style>${FRAME_CSS}</style><script>
    (function(){var give=${JSON.stringify(give).replace(/</g, "\\u003c")};var real=window.fetch;
    window.fetch=function(u,o){var f=String(u).split("/").pop().split("?")[0];return give[f]?Promise.resolve(new Response(JSON.stringify(give[f]))):real(u,o)};
    addEventListener("submit",function(e){e.preventDefault();e.stopImmediatePropagation()},true)})();</` + "script>";
  if (!$(".site", view)) view.innerHTML = '<div class="site"><div class="site-bar"></div></div>';
  const box = $(".site", view);
  $(".site-bar", box).innerHTML = cat
    ? `<p><b>${esc(cat)}</b><br>${n > E.LIMIT ? `<span class="over">${n} photos, ${n - E.LIMIT} more than the ${E.LIMIT} that fit</span>` : `<span class="grey">${plural(n, "photo")}</span>`}</p><a class="btn" href="#tidy/${slug}">Sort this page</a>`
    : '<p><b>My website</b><br><span class="grey">Tap a page to change its photos</span></p>';
  const before = $("iframe", box);
  const frame = document.createElement("iframe");
  frame.title = "My website";
  if (before) frame.style.cssText = `position:absolute;visibility:hidden;left:0;bottom:0;height:${before.offsetHeight}px`;   // swap without a flash
  const ready = new Promise((r) => { frame.onload = r; });
  frame.srcdoc = html.replace(/<head>/i, () => "<head>" + inject).replace('<img id="hero-photo"', '<img id="hero-photo" crossorigin="anonymous"');
  box.append(frame);
  await Promise.race([ready, new Promise((r) => setTimeout(r, 4000))]);
  const doc = frame.contentDocument;
  for (let k = 0; k < 100 && !doc.querySelector("#hang > *"); k++) await new Promise((r) => setTimeout(r, 30));
  if (turn !== drawing) return frame.remove();
  dress(doc, slug, cat, shown);
  box.querySelectorAll("iframe").forEach((f) => { if (f !== frame) f.remove(); });
  frame.style.cssText = "";
  if (y) frame.contentWindow.scrollTo({ top: y, behavior: "instant" });
}
const slugOf = (a) => a.href.replace(SITE, "").replace(/[?#].*$/, "").replace(/\/?(index\.html)?$/, "");
function dress(doc, slug, cat, shown) {
  const missing = (img) => {                               // a photo the website doesn't have yet
    const p = decodeURI(img.currentSrc || img.src).replace(SITE, "");
    if (img.dataset.again || !(mine[p] || config.raw)) return;
    img.dataset.again = 1; img.removeAttribute("srcset"); img.src = mine[p] || config.raw + p;
  };
  doc.addEventListener("error", (e) => { if (e.target.tagName === "IMG") missing(e.target); }, true);
  for (const img of doc.images) if (mine[decodeURI(img.src).replace(SITE, "")] || (img.complete && !img.naturalWidth && img.src.startsWith(SITE + "images/"))) missing(img);
  if (cat) {
    for (const piece of [...doc.querySelectorAll(".piece")]) {
      const m = shown[Number(piece.dataset.i)], box = doc.createElement("div");
      const bin = doc.createElement("button");
      box.className = "pw"; piece.before(box); box.append(piece, bin);
      bin.className = "bin"; bin.type = "button"; bin.innerHTML = BIN;
      bin.setAttribute("aria-label", `Take this photo off ${cat}`);
      bin.onclick = async () => {
        box.classList.add("gone"); await wait(220);
        change({ t: "off", image: m.image, cat }, `Taken off ${cat}`); show(true);
      };
      piece.dataset.image = m.image;
      const img = piece.querySelector("img"), z = sizes[m.image];      // hold the photo's space while it loads, so nothing jumps
      if (z && !img.complete) {
        img.style.setProperty("aspect-ratio", `${z.w} / ${z.h}`, "important");
        img.addEventListener("load", () => img.style.removeProperty("aspect-ratio"), { once: true });
      }
    }
  } else {
    for (const a of doc.querySelectorAll(".cover")) {
      const g = groups.find((x) => E.slug(x.name) === slugOf(a)), list = g ? g.categories : cats().filter((c) => E.slug(c) === slugOf(a));
      const most = Math.max(0, ...list.map((c) => E.count(S, c)));
      if (most > E.LIMIT) a.insertAdjacentHTML("beforeend", `<span class="alert" role="img" aria-label="${most} photos, over ${E.LIMIT}">${most}</span>`);
    }
    const add = (el, to) => {
      if (!el) return;
      const b = doc.createElement("button"); b.className = "swap"; b.type = "button"; b.textContent = "Change photo"; b.onclick = () => go(to); el.append(b);
    };
    add(doc.querySelector(".opening-work"), "home"); add(doc.querySelector(".about-photo"), "about");
  }
  doc.addEventListener("click", (e) => {
    const piece = e.target.closest?.(".piece");
    if (piece) { e.preventDefault(); e.stopImmediatePropagation(); return photoSheet(piece.dataset.image, cat); }
    const a = e.target.closest?.("a");
    if (!a) return;
    if (!a.href.startsWith(SITE)) { if (/^http/.test(a.href)) { a.target = "_blank"; a.rel = "noopener"; } return; }
    e.preventDefault();
    const s = slugOf(a), target = a.hash && doc.querySelector(a.hash);
    if (s !== slug) go(s ? `site/${s}` : "site");
    else if (target) target.scrollIntoView({ behavior: still.matches ? "auto" : "smooth" });
    else doc.defaultView.scrollTo({ top: 0, behavior: still.matches ? "auto" : "smooth" });
  }, true);
}

function photoSheet(image, cat) {
  const m = E.find(S, image).rec, own = m.category === cat;
  openSheet(`<header><h2>${esc(cat)}</h2><button class="close" aria-label="Close">×</button></header><div class="body">${pic(image, 'class="big"')}
    <div class="acts"><button class="btn" data-a="off">Take it off this page</button><button class="btn quiet" data-a="also">Show it on another page too</button>
    ${own ? '<button class="btn quiet" data-a="cover">Use it as this page\'s picture on my home page</button>' : ""}<button class="btn quiet" data-a="home">Use it as my main photo</button></div></div>`);
  $(".acts", sheet).onclick = async (e) => {
    const a = e.target.dataset.a; if (!a) return;
    if (a === "also") {
      const to = await pickPage(image, "Show it on which page?", [], E.pagesOf(m));
      if (to && change({ t: "keep", image, cat: to }, `Also on ${to}`)) show(true);
      return;
    }
    sheet.close();
    const did = a === "off" ? change({ t: "off", image, cat }, `Taken off ${cat}`) : a === "cover" ? change({ t: "cover", image, cat }, `That's the picture for ${cat} now`) : change({ t: "home", image }, "That's your main photo now");
    if (did) show(true); else toast(a === "cover" ? "It's this page's picture already" : "It's your main photo already");
  };
}

/* ---------- Getting around ---------- */
const go = (to) => { if (location.hash === `#${to}`) show(true); else location.hash = to; };
function show(again) {
  if (!base) return;
  const [name, arg] = location.hash.slice(1).split("/");
  const tab = ["site", "tidy"].includes(name) ? "site" : ["", "new"].includes(name) ? "new" : "more";
  document.querySelectorAll("#tabs a").forEach((a) => (a.hash === `#${tab}` ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
  keys = null; drawing++; $("#hint")?.remove();
  const top = view.scrollTop;
  if (name !== "tidy") document.body.classList.remove("tidy");
  if (!again) { toast(""); if (sheet.open) sheet.close(); }
  (Object.hasOwn(screens, name) ? screens[name] : screens.new)(arg, again);
  view.scrollTop = again ? top : 0;
  if ($(".pile", view) && name !== "tidy") hint("swipe", "Swipe right to keep a photo, left if you don't want it. Or use the buttons.");
  if (name === "site" && arg) hint("bin", "Tap the trash can to take a photo off this page. You can always put it back.");
  if (!again) view.focus({ preventScroll: true });
}
addEventListener("hashchange", () => show());
// The focus ring is for the keyboard: after a touch it would make the first page look chosen.
addEventListener("pointerdown", () => document.documentElement.classList.add("by-touch"), true);
addEventListener("keydown", (e) => { if (!["Shift", "Control", "Alt", "Meta"].includes(e.key)) document.documentElement.classList.remove("by-touch"); }, true);

let loadedAt = 0;
function use(files) {
  base = files;
  sizes = JSON.parse(base.images || "{}"); groups = JSON.parse(base.groups || "{}").groups || [];
  rebuild();
}
async function load() {
  const r = await server.load();
  if (sending) return;
  loadedAt = Date.now(); use(r.files); memory.set("base", base);
}
(async () => {
  $("#test-note").hidden = !config.demo;
  view.innerHTML = '<div class="empty"><p class="grey">Getting your photos…</p></div>';
  try { await load(); } catch (e) {
    const kept = e.status ? null : memory.get("base", null);      // no signal: carry on with what this device remembers
    if (kept) use(kept);
    else {
      const [title, text, button] = e.status === 401 ? ["Karen Dodson Murals", "Sign in to sort your photos and change your website.", `<a class="btn" href="${esc(config.signIn)}">Sign in with Google</a>`]
        : [403, 404].includes(e.status) ? ["This Google account can't change the website", "Please ask Max to let you in.", '<button class="btn" data-other>Use another account</button>']
        : ["Your photos didn't load", "Check your signal and try again.", '<a class="btn" href="">Try again</a>'];
      view.innerHTML = `<div class="empty"><h1>${title}</h1><p class="grey">${text}</p>${button}</div>`;
      const other = $("[data-other]", view);
      if (other) other.onclick = async () => { await fetch("/api/auth/sign-out", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }); location.href = config.signIn; };
      $("#tabs").hidden = true; return;
    }
  }
  show();
  if (queue.length) { kept(); send(); }
})();
