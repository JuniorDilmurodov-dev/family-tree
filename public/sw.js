// Service worker: makes the app installable, keeps pages and photos you have
// already opened so they still open without internet (read only), and shows
// reminders (birthdays, remembrance days) sent by /api/reminders.

const VERSION = "v2";
const SHELL = `ft-shell-${VERSION}`; // offline screen and icons
const STATIC = "ft-static"; // Next.js files: names change on every deploy, so no version needed
const PAGES = "ft-pages"; // pages you have opened
const PHOTOS = "ft-photos"; // photos you have seen
const KEEP = [SHELL, STATIC, PAGES, PHOTOS];
const LIMITS = { [STATIC]: 400, [PAGES]: 120, [PHOTOS]: 800 };

const OFFLINE_URL = "/offline.html";
const SHELL_FILES = [OFFLINE_URL, "/icons/icon.svg", "/icons/icon-192.png"];

// How long to wait for the network before showing the saved copy of a page.
const NETWORK_TIMEOUT_MS = 8000;
// Pages are saved again at most this often when you move around inside the app.
const RESAVE_AFTER_MS = 2 * 60 * 1000;
// Pages warmed up from the family home are refreshed at most this often.
const WARM_AFTER_MS = 6 * 60 * 60 * 1000;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((cache) => cache.addAll(SHELL_FILES))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (!KEEP.includes(name)) await caches.delete(name);
      }
      if (self.registration.navigationPreload) await self.registration.navigationPreload.enable();
      await self.clients.claim();
    })(),
  );
});

/* ---------- Which requests are kept ---------- */

// Only read-only family pages are kept. Forms (new, edit, add) need internet anyway.
function isSavablePage(url) {
  if (url.origin !== self.location.origin) return false;
  const p = url.pathname;
  if (p === "/") return true;
  if (!p.startsWith("/f/")) return false;
  return !/\/(new|edit|add)(\/|$)/.test(p);
}

function isStatic(url) {
  return url.origin === self.location.origin && (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/"));
}

// Photos come from Supabase Storage with a signed link that changes every time,
// so they are kept under the file path alone (without the ?token=...).
function isPhoto(url) {
  return /\/storage\/v1\/(object|render\/image)\/(sign|authenticated|public)\//.test(url.pathname);
}
const photoKey = (url) => url.origin + url.pathname;

/* ---------- Small helpers ---------- */

async function trim(cacheName) {
  const max = LIMITS[cacheName];
  if (!max) return;
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}

function pageKey(url) {
  const u = new URL(url);
  u.hash = "";
  return u.href;
}

// Saves a fetched page. A page reached through a redirect (like "/" taking you
// to your family) is saved under both addresses: the first one remembers where it went.
async function savePage(requestUrl, response) {
  if (!response || response.status !== 200 || response.type === "opaqueredirect") return;
  if (!(response.headers.get("content-type") || "").includes("text/html")) return;
  const finalUrl = response.url || requestUrl;
  const body = await response.clone().text();
  const headers = new Headers(response.headers);
  headers.set("x-saved-at", String(Date.now()));
  headers.delete("set-cookie");
  const cache = await caches.open(PAGES);
  const target = new URL(finalUrl);
  if (isSavablePage(target)) {
    await cache.put(pageKey(finalUrl), new Response(body, { status: 200, headers }));
  }
  if (pageKey(finalUrl) !== pageKey(requestUrl) && isSavablePage(new URL(requestUrl))) {
    await cache.put(
      pageKey(requestUrl),
      new Response("", { status: 200, headers: { "x-redirect-to": target.pathname + target.search, "x-saved-at": String(Date.now()) } }),
    );
  }
  await trim(PAGES);
  // A page saved ahead of time needs its script and style files too, or it opens blank.
  await saveFilesIn(body);
  // Keep the small photos (thumbnails) shown on this page, so faces show up offline too.
  await savePhotosIn(body);
}

async function saveFilesIn(html) {
  const found = html.match(/\/_next\/static\/[^"'\s\\<>()]+?\.(?:js|css|woff2)(?:\?dpl=[\w-]+)?(?=["'\s\\<>)])/g);
  if (!found) return;
  const cache = await caches.open(STATIC);
  for (const path of new Set(found)) {
    const url = new URL(path, self.location.origin).href;
    if (await cache.match(url)) continue;
    try {
      const res = await fetch(url);
      if (res.ok) await cache.put(url, res);
    } catch {
      return;
    }
  }
  await trim(STATIC);
}

async function savedPage(url, depth = 0) {
  const cache = await caches.open(PAGES);
  const hit = await cache.match(pageKey(url));
  if (!hit) return null;
  const to = hit.headers.get("x-redirect-to");
  if (to) {
    if (depth > 2) return null;
    const next = new URL(to, self.location.origin).href;
    return (await cache.match(pageKey(next))) ? Response.redirect(next, 302) : null;
  }
  return hit;
}

async function offlineScreen() {
  return (await caches.match(OFFLINE_URL)) || new Response("Offline", { status: 503, headers: { "content-type": "text/plain" } });
}

const timeout = (ms) => new Promise((resolve) => setTimeout(() => resolve("timeout"), ms));

/* ---------- Fetch ---------- */

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  if (request.mode === "navigate") {
    event.respondWith(handlePage(event, url));
    return;
  }
  if (isStatic(url)) {
    event.respondWith(cacheFirst(request, STATIC));
    return;
  }
  if (request.destination === "image" && isPhoto(url)) {
    event.respondWith(handlePhoto(request, url));
  }
  // Everything else (data, page updates inside the app) goes straight to the network.
  // When that fails offline, Next.js reloads the page, and handlePage serves the saved copy.
});

async function handlePage(event, url) {
  const savable = isSavablePage(url);
  const network = (async () => {
    const preload = await event.preloadResponse;
    return preload || fetch(event.request);
  })();
  if (savable) {
    event.waitUntil(network.then((res) => savePage(event.request.url, res.clone())).catch(() => {}));
  }

  const saved = savable ? await savedPage(url.href) : null;
  try {
    // With a saved copy, don't wait forever on a very slow connection.
    const res = saved ? await Promise.race([network, timeout(NETWORK_TIMEOUT_MS)]) : await network;
    if (res === "timeout") return saved;
    return res;
  } catch {
    return saved || offlineScreen();
  }
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) {
    await cache.put(request, res.clone());
    trim(cacheName);
  }
  return res;
}

async function handlePhoto(request, url) {
  const cache = await caches.open(PHOTOS);
  const hit = await cache.match(photoKey(url));
  if (hit) return hit;
  try {
    // Ask with CORS so the saved photo is readable and small in storage.
    const res = await fetch(url.href, { mode: "cors", credentials: "omit" });
    if (res.ok) {
      await cache.put(photoKey(url), res.clone());
      trim(PHOTOS);
    }
    return res;
  } catch {
    return fetch(request);
  }
}

// Finds thumbnail links (…_t.webp / _t.jpg) in a page and saves those photos.
async function savePhotosIn(html) {
  const text = html.replace(/\\u0026/g, "&").replace(/&amp;/g, "&");
  const found = text.match(/https?:\/\/[^"'\s\\<>]+\/storage\/v1\/object\/sign\/[^"'\s\\<>?]+_t\.(?:webp|jpe?g)\?token=[\w.-]+/g);
  if (!found) return;
  const cache = await caches.open(PHOTOS);
  const seen = new Set();
  for (const link of found.slice(0, 120)) {
    const url = new URL(link);
    const key = photoKey(url);
    if (seen.has(key)) continue;
    seen.add(key);
    if (await cache.match(key)) continue;
    try {
      const res = await fetch(url.href, { mode: "cors", credentials: "omit" });
      if (res.ok) await cache.put(key, res);
    } catch {
      return; // offline or blocked: try again next time
    }
  }
  await trim(PHOTOS);
}

/* ---------- Messages from the page ---------- */

const lastSaved = new Map();

async function savePageInBackground(href, minAgeMs) {
  const url = new URL(href, self.location.origin);
  if (!isSavablePage(url)) return;
  const key = pageKey(url.href);
  if (Date.now() - (lastSaved.get(key) || 0) < minAgeMs) return;
  const existing = await (await caches.open(PAGES)).match(key);
  const savedAt = Number(existing?.headers.get("x-saved-at") || 0);
  if (Date.now() - savedAt < minAgeMs) return;
  lastSaved.set(key, Date.now());
  try {
    const res = await fetch(url.href, { credentials: "same-origin", headers: { "x-offline-save": "1" } });
    await savePage(url.href, res);
  } catch {
    // offline: nothing to save
  }
}

self.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type === "save-page" && typeof data.url === "string") {
    // A page opened inside the app (without a full reload): keep a copy for offline.
    event.waitUntil(savePageInBackground(data.url, RESAVE_AFTER_MS));
  } else if (data.type === "warm" && Array.isArray(data.urls)) {
    // The main family pages, saved ahead so they open offline even if not visited yet.
    event.waitUntil(
      (async () => {
        for (const u of data.urls.slice(0, 10)) await savePageInBackground(u, WARM_AFTER_MS);
      })(),
    );
  } else if (data.type === "clear") {
    // Signing out: forget this person's saved pages and photos.
    lastSaved.clear();
    event.waitUntil(Promise.all([caches.delete(PAGES), caches.delete(PHOTOS)]));
  }
});

/* ---------- Reminders ---------- */

self.addEventListener("push", (event) => {
  if (!event.data) return;
  let data;
  try {
    data = event.data.json();
  } catch {
    data = { title: event.data.text() };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "Oila Daraxti", {
      body: data.body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: data.tag,
      data: { url: data.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) {
        if ("navigate" in client && "focus" in client) {
          await client.focus();
          return client.navigate(url);
        }
      }
      return self.clients.openWindow(url);
    })(),
  );
});
