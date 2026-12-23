// The rules for every change Karen can make. The phone, the server and the tests all use this one file.
// A change is a small step ("put this photo in Nurseries"), never a whole file, so it can be applied on top
// of whatever anyone else saved in the meantime. Doing a step twice changes nothing the second time.
//
// State: { murals: [...], posts: [...], removed: [...], site: {...} }
//   murals  = content/murals.json   photos on the site
//   posts   = content/inbox.json    Instagram posts waiting to be sorted
//   removed = content/removed.json  photos she took off or didn't use (the files are kept)

export const LIMIT = 30;
const PATH = /^images\/(facebook|work|uploads)\/(?!.*\.\.)[\w][\w./-]*\.(jpe?g|png|webp)$/i;
export const SITE_FIELDS = ["note", "where", "bio", "photoOfKaren", "email", "phone", "facebook", "instagram", "thumbtack"];
const LINKS = ["facebook", "instagram", "thumbtack"];

export const slug = (s) => String(s).toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export const pagesOf = (m) => [m.category, ...(Array.isArray(m.alsoOn) ? m.alsoOn : [])].filter((c, i, a) => c && a.indexOf(c) === i);
export const onPage = (m, cat) => !m.hidden && pagesOf(m).includes(cat);
export const photosOn = (s, cat) => s.murals.filter((m) => m && m.image && onPage(m, cat));
export const count = (s, cat) => photosOn(s, cat).length;
/** The big photo at the top of the home page. It doesn't have to be on any page. */
export const topPhoto = (s) => s.site.topPhoto || (s.murals.find((m) => m.featured && !m.hidden) || s.murals.find((m) => !m.hidden))?.image || "";
/** The Instagram post a photo came from; photos of one post are one mural. */
export const postId = (image) => (/\/((?:ig-)?\d+(?:_\d+)?)-\d+\.\w+$/.exec(image) || [])[1] || "";
const order = (image) => Number((/-(\d+)\.\w+$/.exec(image) || [])[1] || 0);

export const waiting = (s) => s.posts.flatMap((post, p) => (post.photos || []).filter(Boolean).map((image, n, all) =>
  ({ image, post, p, n: n + 1, of: all.length })));
/** Everything she can put back: the removed list, plus photos hidden in the old editor. */
export const putBackable = (s) => [
  ...s.removed,
  ...s.murals.filter((m) => m.hidden).map((m) => ({ image: m.image, category: m.category, from: "site", at: "" })),
];

export function find(s, image) {
  const i = s.murals.findIndex((m) => m.image === image);
  if (i >= 0) return { where: "murals", i, rec: s.murals[i] };
  const p = s.posts.findIndex((x) => (x.photos || []).includes(image));
  if (p >= 0) return { where: "posts", i: p, n: s.posts[p].photos.indexOf(image), rec: s.posts[p] };
  const r = s.removed.findIndex((x) => x.image === image);
  if (r >= 0) return { where: "removed", i: r, rec: s.removed[r] };
  return null;
}

function takeOut(s, image) {
  const at = find(s, image);
  if (!at) return null;
  if (at.where === "murals") s.murals.splice(at.i, 1);
  if (at.where === "removed") s.removed.splice(at.i, 1);
  if (at.where === "posts") {
    const post = at.rec;
    post.photos = post.photos.filter((x) => x !== image);
    // The old editor deletes "downloaded" files that are no longer in a post, so a sorted photo must leave that list too.
    post.downloaded = (post.downloaded || []).filter((x) => x !== image);
    if (!post.photos.length) {
      for (const x of post.downloaded) if (!find(s, x)) s.removed.unshift({ image: x, category: "", from: "new", at: post.posted || "" });
      s.posts.splice(at.i, 1);
    }
  }
  return at;
}

function hang(s, image, cat, extra = {}) {
  // With no main photo chosen the site uses the first in the list. New photos go first, so hold on to the one she has now.
  if (!s.site.topPhoto && topPhoto(s)) s.site.topPhoto = topPhoto(s);
  const id = postId(image);
  const kin = id ? s.murals.filter((m) => m.category === cat && !m.hidden && postId(m.image) === id) : [];
  const m = { category: cat, image, featured: false, cover: false, hidden: false, alsoOn: [], ...extra };
  if (!kin.length) { s.murals.unshift(m); return; }
  let name = kin.map((k) => k.project).find(Boolean);
  if (!name) {
    const used = new Set(s.murals.map((x) => x.project));
    let k = 1; while (used.has(`${cat} ${k}`)) k++;
    name = `${cat} ${k}`;
  }
  for (const k of kin) if (!k.project) k.project = name;
  m.project = name;
  const after = kin.filter((k) => order(k.image) < order(image)).pop();
  s.murals.splice(after ? s.murals.indexOf(after) + 1 : s.murals.indexOf(kin[0]), 0, m);
}

/** Applies one change. Returns true if anything changed. */
export function apply(s, op) {
  const at = op.image ? find(s, op.image) : null;
  switch (op.t) {
    case "keep": {                                   // a new or removed photo goes on a page
      if (!at) return false;
      if (at.where === "murals" && !at.rec.hidden) {
        if (pagesOf(at.rec).includes(op.cat)) return false;
        at.rec.alsoOn = [...(at.rec.alsoOn || []), op.cat];   // someone else put it on another page: it shows on both
        return true;
      }
      const old = at.rec;
      takeOut(s, op.image);
      hang(s, op.image, op.cat, at.where === "posts" ? {} : Object.fromEntries(["title", "caption"].filter((k) => old[k]).map((k) => [k, old[k]])));
      return true;
    }
    case "no": {                                     // a new photo she doesn't want
      if (!at || at.where !== "posts") return false;
      takeOut(s, op.image);
      s.removed.unshift({ image: op.image, category: "", from: "new", at: op.at || "" });
      return true;
    }
    case "off": {                                    // comes off one page
      if (!at || at.where !== "murals" || !pagesOf(at.rec).includes(op.cat)) return false;
      const left = pagesOf(at.rec).filter((c) => c !== op.cat);
      if (left.length) {
        if (at.rec.category === op.cat) { at.rec.cover = false; delete at.rec.project; }
        at.rec.category = left[0]; at.rec.alsoOn = left.slice(1);
        return true;
      }
      const { image, title, caption, project } = at.rec;
      if (!s.site.topPhoto && topPhoto(s) === image) s.site.topPhoto = image;      // off the page, still at the top of the home page
      s.murals.splice(at.i, 1);
      s.removed.unshift({ image, category: op.cat, from: "site", at: op.at || "", ...(title && { title }), ...(caption && { caption }), ...(project && { project }) });
      return true;
    }
    case "put": {                                    // undo: back exactly where it was
      const same = at && at.where === op.where && (op.where === "posts" || JSON.stringify(at.rec) === JSON.stringify(op.rec));
      if (same) return false;
      if (op.where !== "posts") {
        if (at) takeOut(s, op.image);
        s[op.where].splice(Math.min(op.i, s[op.where].length), 0, structuredClone(op.rec));
        return true;
      }
      if (at) takeOut(s, op.image);
      const key = (x) => x.link || (x.photos || [])[0];
      let post = s.posts.find((x) => key(x) === key(op.rec) || (x.photos || []).some((y) => postId(y) && postId(y) === postId(op.image)));
      if (!post) {
        post = { ...structuredClone(op.rec), photos: [], downloaded: [] };
        s.posts.splice(Math.min(op.i, s.posts.length), 0, post);
      }
      post.photos.splice(Math.min(op.n ?? 0, post.photos.length), 0, op.image);
      post.downloaded = [...new Set([...(post.downloaded || []), op.image])];
      return true;
    }
    case "home": {                                   // the big photo on the home page
      if (!at || s.site.topPhoto === op.image) return false;
      s.site.topPhoto = op.image;
      return true;
    }
    case "cover": {
      if (!at || at.where !== "murals" || at.rec.category !== op.cat) return false;
      const own = s.murals.filter((m) => m.category === op.cat);
      if (at.rec.cover && own.filter((m) => m.cover).length === 1) return false;
      for (const m of own) m.cover = m.image === op.image;
      return true;
    }
    case "add": {                                    // a photo from her phone; the file goes up with it
      if (at) return false;
      hang(s, op.image, op.cat);
      return true;
    }
    case "site": {
      let did = false;
      for (const k of SITE_FIELDS) if (k in op.set && s.site[k] !== op.set[k]) { s.site[k] = op.set[k]; did = true; }
      return did;
    }
  }
  return false;
}

/** The step that undoes `op`, worked out before it is applied. */
export function undoOf(s, op) {
  if (op.t === "site") return { t: "site", set: Object.fromEntries(Object.keys(op.set).map((k) => [k, s.site[k] ?? ""])) };
  if (op.t === "home") { const image = topPhoto(s); return image ? { t: "home", image } : null; }
  if (op.t === "cover") { const was = s.murals.find((m) => m.category === op.cat && m.cover); return was ? { t: "cover", image: was.image, cat: op.cat } : null; }
  if (op.t === "add") return { t: "off", image: op.image, cat: op.cat };
  const at = find(s, op.image);
  return at && { t: "put", image: op.image, where: at.where, i: at.i, n: at.n, rec: structuredClone(at.rec) };
}

/** Why a change from the network can't be accepted, or "" if it's fine. The server checks every one. */
export function problem(op, cats) {
  const text = (v, max) => typeof v === "string" && v.length <= max;
  if (!op || typeof op !== "object") return "not a change";
  if (op.at && !/^\d{4}-\d\d-\d\d$/.test(op.at)) return "bad date";
  if (op.t === "site") {
    if (!op.set || typeof op.set !== "object") return "nothing to set";
    for (const [k, v] of Object.entries(op.set)) {
      if (!SITE_FIELDS.includes(k) || !text(v, k === "bio" ? 6000 : 300)) return `can't set ${k}`;
      if (LINKS.includes(k) && v && !/^https?:\/\//i.test(v)) return `${k} isn't a web address`;
      if (k === "photoOfKaren" && v && !PATH.test(v)) return "not a photo on the site";
    }
    if (op.sha && (!/^[0-9a-f]{40}$/.test(op.sha) || !String(op.set.photoOfKaren).startsWith("images/uploads/"))) return "not an upload";
    return "";
  }
  if (!text(op.image, 200) || !PATH.test(op.image)) return "not a photo on the site";
  if (["keep", "off", "cover", "add"].includes(op.t)) {
    if (!text(op.cat, 80) || (op.t !== "off" && !cats.includes(op.cat))) return `no page called ${op.cat}`;
    if (op.t === "add" && (!op.image.startsWith("images/uploads/") || !/^[0-9a-f]{40}$/.test(op.sha || ""))) return "not an upload";
    return "";
  }
  if (op.t === "no" || op.t === "home") return "";
  if (op.t === "put") {
    if (!["murals", "posts", "removed"].includes(op.where) || !Number.isInteger(op.i) || op.i < 0) return "bad place";
    if (!op.rec || typeof op.rec !== "object" || JSON.stringify(op.rec).length > 8000) return "bad record";
    if (op.where !== "posts" && op.rec.image !== op.image) return "wrong photo";
    return "";
  }
  return "unknown change";
}

export const parse = (files) => ({
  murals: files.murals?.murals || [], posts: files.inbox?.posts || [],
  removed: files.removed?.photos || [], site: files.site || {},
});
