const CACHE_PREFIX = "trajeto-" + encodeURIComponent(new URL(self.registration.scope).pathname) + "-";
const VERSION = CACHE_PREFIX + "v33";
const NETWORK_TIMEOUT_MS = 4000;
const STATIC_CACHE = VERSION + "-static";
const DATA_CACHE = VERSION + "-data";
const MAP_CACHE = VERSION + "-map";

const CORE_SNAPSHOTS = ["./data/aguas-lindas-anp.json", "./data/aguas-lindas-anp-precos.json"];
const OPTIONAL_OFFLINE_SNAPSHOTS = ["./data/aguas-lindas-offline-map.json", "./data/aguas-lindas-city-atlas.json"];
const LOCAL_SNAPSHOTS = [...CORE_SNAPSHOTS, ...OPTIONAL_OFFLINE_SNAPSHOTS];

const SHELL_DOCUMENTS = ["./", "./index.html", "./404.html"];
const STATIC_SHELL = [
  ...SHELL_DOCUMENTS,
  "./site.webmanifest",
  "./favicon.svg",
  "./icon-192.png",
  "./icon-512.png",
  "./icon-512-maskable.png",
  "./icon-1024.png",
  "./robots.txt",
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(STATIC_CACHE)
      .then(async cache => {
        const response = await fetch("./index.html?precache=" + VERSION, { cache: "no-store" });
        if (!response.ok) throw new Error("App indisponível");
        // Use the same fresh document that identifies this build's assets.
        // The browser's HTTP cache may still contain an older index.html.
        for (const path of SHELL_DOCUMENTS) await cache.put(path, response.clone());
        const html = await response.text();

        // A public filename keeps the manifest inside the Pages artifact.
        // Installation only succeeds after all route chunks have been saved.
        const manifestResponse = await fetch("./offline-assets.json?precache=" + VERSION, { cache: "no-store" });
        if (!manifestResponse.ok) throw new Error("Pacote offline indisponível");
        const manifest = await manifestResponse.json();
        // The same chunk can appear as an absolute preload and a relative
        // manifest entry. Fetch it once, retaining HTML-only dependencies.
        const assets = new Set([
          ...STATIC_SHELL,
          ...collectIndexAssets(html),
          ...collectManifestAssets(manifest, false),
        ].map(path => new URL(path, self.registration.scope).href));
        for (const path of SHELL_DOCUMENTS) assets.delete(new URL(path, self.registration.scope).href);
        await precacheFresh(cache, [...assets]);
        await preservePreparedBusinesses(cache, manifest);
        await cache.put("./offline-assets.json", new Response(JSON.stringify(manifest), {
          headers: { "Content-Type": "application/json" },
        }));
      })
      .then(() => caches.open(DATA_CACHE))
      .then(async cache => {
        // Keep /postos useful after the first install without forcing phones to download
        // the ~1.28 MB map + atlas package. Heavy snapshots are cached on first
        // use or by RESTORE_OFFLINE when the user explicitly prepares offline access.
        await precacheFresh(cache, CORE_SNAPSHOTS);
        await preservePreparedSnapshots(cache);
      })
      .then(() => caches.open(MAP_CACHE))
  );
});

// Updating a prepared device must not discard its offline map when old caches retire.
// Refresh into this build; never label an older snapshot as newly prepared.
async function preservePreparedSnapshots(cache) {
  const previous = (await caches.keys()).filter(key =>
    key.startsWith(CACHE_PREFIX) && key.endsWith("-data") && key !== DATA_CACHE
  );
  for (const key of previous) {
    const old = await caches.open(key);
    const saved = await Promise.all(OPTIONAL_OFFLINE_SNAPSHOTS.map(path => old.match(path)));
    if (saved.every(Boolean)) {
      // A failure rejects install, leaving the active version and its caches intact.
      await precacheFresh(cache, OPTIONAL_OFFLINE_SNAPSHOTS);
      return;
    }
  }
}

// A prepared older installation keeps its commercial coverage through updates.
// Match source identities in its own manifest; hashed filenames change per build.
async function preservePreparedBusinesses(cache, manifest) {
  const previous = (await caches.keys()).filter(key =>
    key.startsWith(CACHE_PREFIX) && key.endsWith("-static") && key !== STATIC_CACHE
  );
  for (const key of previous) {
    const old = await caches.open(key);
    const response = await old.match("./offline-assets.json", { ignoreVary: true });
    if (!response) continue;
    const entries = Object.entries(await response.json()).filter(([key, entry]) => isBusinessEntry(key, entry));
    if (!entries.length) continue;
    const saved = await Promise.all(entries.map(([, entry]) => old.match("./" + entry.file, { ignoreVary: true })));
    if (saved.every(Boolean)) {
      const core = new Set(collectManifestAssets(manifest, false));
      await precacheFresh(cache, collectManifestAssets(manifest).filter(asset => !core.has(asset)));
      return;
    }
  }
}

async function precacheFresh(cache, assets) {
  // Avoid downloading every route/data chunk at once while a phone is opening
  // the app. Installation still waits for the complete offline package.
  for (let index = 0; index < assets.length; index += 3) {
    await cache.addAll(assets.slice(index, index + 3).map(asset => new Request(new URL(asset, self.registration.scope), { cache: "reload" })));
  }
}

self.addEventListener("activate", event => {
  event.waitUntil(
    Promise.all([
      // Installation already prepared the complete package. Take control
      // promptly; retiring old cache versions must not delay clients.claim().
      self.clients.claim(),
      caches.keys().then(keys => Promise.all(
        keys
          .filter(key => key.startsWith(CACHE_PREFIX) && key !== STATIC_CACHE && key !== DATA_CACHE && key !== MAP_CACHE)
          .map(key => caches.delete(key))
      )),
    ])
  );
});

// Concurrent tabs must share one offline preparation. Otherwise each tab
// downloads the same chunks and competes for CacheStorage/network resources.
let pendingOfflineRestore = null;
let lastOfflineProgress = null;
const offlineRestoreListeners = new Set();

function restoreOfflineOnce(onProgress) {
  if (onProgress) {
    offlineRestoreListeners.add(onProgress);
    // A second tab can join after downloads have started.
    if (lastOfflineProgress) {
      try { onProgress(lastOfflineProgress); } catch {}
    }
  }
  if (!pendingOfflineRestore) {
    pendingOfflineRestore = restoreOfflinePackage(progress => {
      lastOfflineProgress = progress;
      for (const notify of offlineRestoreListeners) {
        // A tab can close while the shared preparation is running.
        try { notify(progress); } catch {}
      }
    }).finally(() => {
      pendingOfflineRestore = null;
      lastOfflineProgress = null;
      offlineRestoreListeners.clear();
    });
  }
  return pendingOfflineRestore;
}

self.addEventListener("message", event => {
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
  if (event.data?.type === "OFFLINE_STATUS" && event.ports?.[0]) {
    event.waitUntil(offlineStatus().then(status => event.ports[0].postMessage(status)));
  }
  if (event.data?.type === "RESTORE_OFFLINE" && event.ports?.[0]) {
    const port = event.ports[0];
    // Older pages expect one final response; progress requires explicit opt-in.
    const notify = event.data.progress === true
      ? progress => port.postMessage({ type: "OFFLINE_PROGRESS", ...progress })
      : undefined;
    event.waitUntil(restoreOfflineOnce(notify).then(status => port.postMessage(status)));
  }
});

function collectIndexAssets(html) {
  const assets = new Set();
  const matches = html.matchAll(/(?:src|href)="([^"]+)"/g);
  for (const match of matches) {
    const asset = match[1];
    if (!asset || asset.startsWith("data:") || asset.startsWith("#") || asset.startsWith("http:") || asset.startsWith("https:")) continue;
    if (!/\.(?:js|css|png|svg|webmanifest|ico)$/i.test(asset)) continue;
    try {
      const url = new URL(asset, self.location.href);
      if (url.origin === self.location.origin) assets.add(url.toString());
    } catch {}
  }
  return [...assets];
}

function isBusinessEntry(key, entry) {
  return /^src\/data\/businesses\/part-.*\.json$/.test(entry?.src || key);
}

function collectManifestAssets(manifest, includeBusinesses = true) {
  const assets = new Set();
  const visited = new Set();
  const visit = entry => {
    if (!entry || typeof entry !== "object" || visited.has(entry)) return;
    visited.add(entry);
    if (typeof entry.file === "string") assets.add("./" + entry.file.replace(/^\//, ""));
    for (const css of Array.isArray(entry.css) ? entry.css : []) {
      if (typeof css === "string") assets.add("./" + css.replace(/^\//, ""));
    }
    for (const asset of Array.isArray(entry.assets) ? entry.assets : []) {
      if (typeof asset === "string") assets.add("./" + asset.replace(/^\//, ""));
    }
    for (const key of ["imports", "dynamicImports"]) {
      for (const imported of Array.isArray(entry[key]) ? entry[key] : []) {
        const target = manifest[imported];
        if (target && (includeBusinesses || !isBusinessEntry(imported, target))) visit(target);
      }
    }
  };
  for (const [key, entry] of Object.entries(manifest)) {
    if (includeBusinesses || !isBusinessEntry(key, entry)) visit(entry);
  }
  return [...assets];
}

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  if (url.origin !== self.location.origin) return;

  // Private API responses must never enter a shared browser cache.
  if (url.pathname.includes("/api/")) return;
  if (!url.href.startsWith(self.registration.scope)) return;

  if (url.pathname.includes("/data/")) {
    const snapshot = LOCAL_SNAPSHOTS.find(path => new URL(path, self.registration.scope).pathname === url.pathname);
    event.respondWith(snapshot ? installedSnapshot(snapshot) : networkFirst(request, DATA_CACHE));
    return;
  }

  if (url.pathname.includes("/maps/") || url.pathname.includes("/tiles/")) {
    event.respondWith(staleWhileRevalidate(request, MAP_CACHE, event));
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(appNavigation(request));
    return;
  }

  event.respondWith(installedStaticAsset(request));
});

async function installedStaticAsset(request) {
  const cache = await caches.open(STATIC_CACHE);
  // The build revision changes whenever bundled content changes. Revalidating
  // saved assets wastes mobile data and can replace the pinned installed HTML.
  const cached = await cache.match(request, { ignoreVary: true });
  if (cached) return cached;
  return networkFirst(request, STATIC_CACHE);
}

async function appNavigation(request) {
  const cache = await caches.open(STATIC_CACHE);
  // The active worker owns one complete build. Keep its document pinned until
  // the waiting worker is accepted; live HTML may reference unsaved new chunks.
  const shell = await cache.match("./index.html", { ignoreVary: true });
  if (shell) return shell;
  try {
    return await fetchWithTimeout(request);
  } catch {
    return new Response("Trajeto indisponível offline. Abra com internet para preparar o acesso.", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
}

async function staleWhileRevalidate(request, cacheName, event) {
  const cache = await caches.open(cacheName);
  // Versioned static assets are identical for every Origin header.
  const cached = await cache.match(request, { ignoreVary: true });
  const network = fetch(request)
    .then(async response => {
      if (response.ok) await safeCachePut(cache, request, response);
      return response;
    })
    .catch(() => cached);

  if (event) event.waitUntil(network.then(() => undefined));
  return cached || await network || new Response("", { status: 504 });
}

async function networkFirst(request, cacheName) {
  const cache = await caches.open(cacheName);

  try {
    const response = await fetchWithTimeout(request);
    if (response.ok) await safeCachePut(cache, request, response);
    if (!response.ok) return await cache.match(request, { ignoreVary: true }) || response;
    return response;
  } catch {
    return (
      await cache.match(request, { ignoreVary: true }) ||
      new Response("Sem conexão. Os dados dessa consulta ainda não foram armazenados neste dispositivo.", {
        status: 503,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      })
    );
  }
}



// A single failed request during an explicit offline download should not
// discard an otherwise healthy package. Retry network errors once, but never
// retry HTTP errors or unexpected HTML/asset content (which may mean that the
// installed build has been removed from Pages).
async function fetchOfflineAsset(request) {
  try {
    return await fetchWithTimeout(request);
  } catch {
    return await fetchWithTimeout(request);
  }
}

async function fetchWithTimeout(request) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), NETWORK_TIMEOUT_MS);
  try {
    return await fetch(request, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

// A Pages fallback can be an HTML document with HTTP 200. Cache presence
// alone is not proof that an offline JSON snapshot is usable.
function isCachedJsonSnapshot(response) {
  return Boolean(response?.ok && /(?:\/json|\+json)(?:;|$)/i.test(
    (response.headers.get("Content-Type") || "").trim()
  ));
}

// CacheStorage.keys() lists the committed Request URLs once instead of
// opening a Response object for every static chunk. The former individual
// match() calls only checked existence, not body validity. JSON snapshots
// remain separately checked for a usable content type.
async function cachedStaticUrls(cache) {
  return new Set((await cache.keys()).map(request => request.url));
}

function hasCachedStaticAsset(urls, asset) {
  return urls.has(new URL(asset, self.registration.scope).href);
}

async function offlineStatus() {
  try {
    const cache = await caches.open(STATIC_CACHE);
    const response = await cache.match("./offline-assets.json", { ignoreVary: true });
    if (!response) return { ready: false };
    const manifest = await response.json();
    const assets = [...new Set([...STATIC_SHELL, ...collectManifestAssets(manifest)])];
    const savedUrls = await cachedStaticUrls(cache);
    const data = await caches.open(DATA_CACHE);
    const snapshots = await Promise.all(LOCAL_SNAPSHOTS.map(asset => data.match(asset, { ignoreVary: true })));
    const coreAssets = new Set([...STATIC_SHELL, ...collectManifestAssets(manifest, false)]);
    // Essential routes, public services, stations and ANP snapshots are usable
    // even before the separately prepared commercial catalog / heavy map data.
    // Never equate optional coverage with a failed core PWA installation.
    const coreReady = [...coreAssets].every(asset => hasCachedStaticAsset(savedUrls, asset)) &&
      snapshots.slice(0, CORE_SNAPSHOTS.length).every(isCachedJsonSnapshot);
    const businessesReady = assets.every(asset => coreAssets.has(asset) || hasCachedStaticAsset(savedUrls, asset));
    return {
      ready: assets.every(asset => hasCachedStaticAsset(savedUrls, asset)) && snapshots.every(isCachedJsonSnapshot),
      coreReady, businessesReady, version: VERSION,
    };
  } catch {
    return { ready: false };
  }
}

async function restoreOfflinePackage(onProgress = () => {}) {
  try {
    const cache = await caches.open(STATIC_CACHE);
    const manifest = await cache.match("./offline-assets.json", { ignoreVary: true });
    if (!manifest) return { ready: false, reason: "update" };
    // Recover the document from this installed build only. Downloading today's
    // HTML into an older package would mix incompatible versions.
    const shell = await cache.match("./index.html", { ignoreVary: true }) ||
      await cache.match("./", { ignoreVary: true }) || await cache.match("./404.html", { ignoreVary: true });
    if (!shell) return { ready: false, reason: "update" };
    for (const path of ["./", "./index.html", "./404.html"]) {
      if (!await cache.match(path, { ignoreVary: true })) await cache.put(path, shell.clone());
    }
    const assets = [...new Set([...STATIC_SHELL, ...collectManifestAssets(await manifest.json())])];
    const missing = [];
    // Check the static inventory once; retain manifest order, bounded
    // download batches and the separate JSON validation below.
    const savedUrls = await cachedStaticUrls(cache);
    for (const asset of assets) {
      if (!hasCachedStaticAsset(savedUrls, asset)) missing.push({ cache, asset });
    }
    const data = await caches.open(DATA_CACHE);
    for (const asset of LOCAL_SNAPSHOTS) {
      if (!isCachedJsonSnapshot(await data.match(asset, { ignoreVary: true }))) missing.push({ cache: data, asset });
    }
    // Keep downloads bounded on phones. A missing old chunk may have been
    // removed by a deployment: never cache an HTML fallback as JavaScript.
    let completed = 0;
    if (missing.length) onProgress({ stage: "downloading", completed, total: missing.length });
    for (let index = 0; index < missing.length; index += 6) {
      await Promise.all(missing.slice(index, index + 6).map(async ({ cache: target, asset }) => {
        const url = new URL(asset, self.registration.scope);
        if (url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope) || url.pathname.includes("/api/")) throw new Error("update");
        const response = await fetchOfflineAsset(new Request(url, { cache: "reload" }));
        const type = response.headers.get("Content-Type") || "";
        if (!response.ok ||
          (/\.js$/.test(url.pathname) && !/(?:javascript|ecmascript)/i.test(type)) ||
          (/\.css$/.test(url.pathname) && !/text\/css/i.test(type)) ||
          (/\.json$/.test(url.pathname) && !/json/i.test(type))) throw new Error("update");
        if (/\.json$/.test(url.pathname)) await response.clone().json();
        await target.put(asset, response);
        onProgress({ stage: "downloading", completed: ++completed, total: missing.length });
      }));
    }
    onProgress({ stage: "verifying" });
    return await offlineStatus();
  } catch (error) {
    // Optional downloads can fail after the essential shell/ANP package was
    // already saved. Return its real cached coverage instead of discarding
    // coreReady/businessesReady and making the UI claim everything is offline.
    // Keep the full-package flag false: this preparation did not complete.
    const cached = await offlineStatus();
    return {
      ...cached,
      ready: false,
      reason: error?.name === "QuotaExceededError" ? "storage" : error?.message === "update" ? "update" : "connection",
    };
  }
}


async function safeCachePut(cache, request, response) {
  try {
    await cache.put(request, response.clone());
  } catch {
    // A full or disabled cache must not break a successful network response.
  }
}


async function installedSnapshot(path) {
  const cache = await caches.open(DATA_CACHE);
  // Bundled data belongs to the installed build, just like its route chunks.
  // Serve it immediately even on slow or captive networks, including query URLs.
  const cached = await cache.match(path, { ignoreVary: true });
  return cached || networkFirst(new Request(new URL(path, self.registration.scope)), DATA_CACHE);
}
