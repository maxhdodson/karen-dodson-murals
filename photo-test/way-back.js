// The one-step way back: put {"open": "old"} in content/editor.json on the website, and this page opens the old editor
// instead. It is a file of its own, so it works even if the app itself has a fault.
import("./config.js").then(async ({ default: c }) => {
  const r = await fetch(new URL("content/editor.json?t=" + Date.now(), new URL(c.site, location.href)), { cache: "no-store" });
  if (r.ok && (await r.json()).open === "old" && c.old) location.replace(c.old);
}).catch(() => {});
