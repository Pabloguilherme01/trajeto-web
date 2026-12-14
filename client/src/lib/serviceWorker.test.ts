import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

function loadWorker(cached?: Response) {
  const cache = { match: vi.fn(async (_request: unknown, options?: CacheQueryOptions) => options?.ignoreVary ? cached : undefined), put: vi.fn(), keys: vi.fn(async (): Promise<Request[]> => []), delete: vi.fn() };
  const context: Record<string, any> = {
    self: { addEventListener: vi.fn(), registration: { scope: "https://example.com/trajeto-web/" }, location: new URL("https://example.com/trajeto-web/sw.js"), clients: { claim: vi.fn() }, skipWaiting: vi.fn() },
    Response, Request, URL, AbortController, setTimeout, clearTimeout,
    caches: { open: vi.fn(async () => cache), keys: vi.fn(async () => []), delete: vi.fn() },
    fetch: vi.fn(async () => { throw new Error("offline"); }),
  };
  runInNewContext(readFileSync(new URL("../../public/sw.js", import.meta.url), "utf8"), context);
  return { ...context, cache };
}

function recoverableWorker(missing: string[]) {
  const worker = loadWorker();
  const absent = new Set(missing);
  const saved = new Map<string, Response>();
  const path = (request: string | Request) => "./" + new URL(typeof request === "string" ? request : request.url, worker.self.registration.scope).pathname.replace("/trajeto-web/", "");
  worker.cache.match.mockImplementation(async (request: string | Request) => {
    const key = path(request);
    if (absent.has(key)) return undefined;
    if (saved.has(key)) return saved.get(key)!.clone();
    if (key === "./offline-assets.json") return new Response(JSON.stringify({ main: { file: "assets/installed.js" } }));
    if (key.endsWith(".json")) return new Response("{}", { headers: { "Content-Type": "application/json" } });
    return new Response(key.endsWith(".js") ? "installed code" : '<script src="./assets/installed.js"></script>', { headers: { "Content-Type": key.endsWith(".js") ? "text/javascript" : "text/html" } });
  });
  worker.cache.put.mockImplementation(async (request: string | Request, response: Response) => { const key = path(request); saved.set(key, response.clone()); absent.delete(key); });
  // Model CacheStorage.keys() as a snapshot of the committed static entries.
  // Snapshot JSON validity is still checked separately through match().
  worker.cache.keys.mockImplementation(async () => {
    const staticFiles = [
      "./", "./index.html", "./site.webmanifest", "./favicon.svg",
      "./icon-192.png", "./icon-512.png", "./icon-512-maskable.png",
      "./icon-1024.png", "./robots.txt", "./404.html",
      "./assets/installed.js", "./assets/business.js",
    ];
    return [...new Set([...staticFiles, ...saved.keys()])]
      .filter(asset => !absent.has(asset))
      .map(asset => new Request(new URL(asset, worker.self.registration.scope)));
  });
  return { worker, saved };
}

describe("service worker", () => {
  it.each([false, true])("keeps preparation compatible with clients requesting progress: %s", async progress => {
    const { worker } = recoverableWorker(["./assets/installed.js"]);
    worker.fetch.mockResolvedValue(new Response("installed code", { headers: { "Content-Type": "text/javascript" } }));
    const receive = worker.self.addEventListener.mock.calls.find((call: any[]) => call[0] === "message")[1];
    const postMessage = vi.fn();
    let completion!: Promise<unknown>;
    receive({ data: { type: "RESTORE_OFFLINE", ...(progress ? { progress } : {}) }, ports: [{ postMessage }], waitUntil: (promise: Promise<unknown>) => { completion = promise; } });
    await completion;
    expect(postMessage).toHaveBeenLastCalledWith(expect.objectContaining({ ready: true }));
    if (progress) {
      expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: "OFFLINE_PROGRESS", completed: 1, total: 1 }));
    } else expect(postMessage).toHaveBeenCalledTimes(1);
  });
  it("shares one download across simultaneous tabs and sends each final status", async () => {
    const { worker } = recoverableWorker(["./assets/installed.js"]);
    let releaseDownload!: (response: Response) => void;
    worker.fetch.mockImplementation(() => new Promise<Response>(resolve => {
      releaseDownload = resolve;
    }));
    const receive = worker.self.addEventListener.mock.calls.find((call: any[]) => call[0] === "message")[1];
    const runTab = () => {
      const postMessage = vi.fn();
      let complete!: Promise<unknown>;
      receive({
        data: { type: "RESTORE_OFFLINE", progress: true },
        ports: [{ postMessage }],
        waitUntil: (task: Promise<unknown>) => { complete = task; },
      });
      return { complete, postMessage };
    };

    const first = runTab();
    await vi.waitFor(() => expect(worker.fetch).toHaveBeenCalledTimes(1));
    const second = runTab();
    // The later subscriber receives the latest progress without starting a
    // second download. Each tab keeps its own terminal response.
    expect(worker.fetch).toHaveBeenCalledTimes(1);
    expect(second.postMessage).toHaveBeenCalledWith(expect.objectContaining({
      type: "OFFLINE_PROGRESS", stage: "downloading", total: 1,
    }));
    releaseDownload(new Response("installed code", { headers: { "Content-Type": "text/javascript" } }));
    await Promise.all([first.complete, second.complete]);
    for (const tab of [first, second]) {
      expect(tab.postMessage).toHaveBeenLastCalledWith(expect.objectContaining({
        ready: true, businessesReady: true,
      }));
    }
    expect(worker.fetch).toHaveBeenCalledTimes(1);
  });

  it("releases the shared restore after failure so a later attempt can retry", async () => {
    const { worker } = recoverableWorker(["./assets/installed.js"]);
    const receive = worker.self.addEventListener.mock.calls.find((call: any[]) => call[0] === "message")[1];
    const send = async () => {
      const postMessage = vi.fn();
      let complete!: Promise<unknown>;
      receive({
        data: { type: "RESTORE_OFFLINE" },
        ports: [{ postMessage }],
        waitUntil: (task: Promise<unknown>) => { complete = task; },
      });
      await complete;
      return postMessage;
    };
    worker.fetch.mockRejectedValueOnce(new Error("temporary connection"));
    worker.fetch.mockRejectedValueOnce(new Error("connection still unavailable"));
    expect((await send()).mock.lastCall?.[0]).toMatchObject({ ready: false, reason: "connection" });
    worker.fetch.mockResolvedValueOnce(new Response("installed code", { headers: { "Content-Type": "text/javascript" } }));
    expect((await send()).mock.lastCall?.[0]).toMatchObject({ ready: true });
    expect(worker.fetch).toHaveBeenCalledTimes(3);
  });

  it("retries a transient offline asset failure once and commits only a valid response", async () => {
    const { worker, saved } = recoverableWorker(["./assets/installed.js"]);
    worker.fetch.mockRejectedValueOnce(new Error("network stalled"));
    worker.fetch.mockResolvedValueOnce(new Response("installed code", { headers: { "Content-Type": "text/javascript" } }));
    expect(await worker.restoreOfflinePackage()).toMatchObject({ ready: true });
    expect(worker.fetch).toHaveBeenCalledTimes(2);
    expect(await saved.get("./assets/installed.js")!.text()).toBe("installed code");
  });

  it("reports essential readiness separately when business chunks and heavy maps are not prepared", async () => {
    const { worker } = recoverableWorker([
      "./assets/business.js",
      "./data/aguas-lindas-offline-map.json",
    ]);
    const originalMatch = worker.cache.match.getMockImplementation()!;
    worker.cache.match.mockImplementation(async (request: string | Request, options?: CacheQueryOptions) => {
      const key = "./" + new URL(typeof request === "string" ? request : request.url, worker.self.registration.scope).pathname.replace("/trajeto-web/", "");
      if (key === "./offline-assets.json") return new Response(JSON.stringify({
        main: { file: "assets/installed.js" },
        "src/data/businesses/part-00.json": {
          src: "src/data/businesses/part-00.json",
          file: "assets/business.js",
        },
      }));
      return originalMatch(request, options);
    });
    expect(await worker.offlineStatus()).toMatchObject({
      ready: false, coreReady: true, businessesReady: false,
    });
  });

  it("does not claim the essential offline core is ready when ANP data is missing", async () => {
    const { worker } = recoverableWorker(["./data/aguas-lindas-anp.json"]);
    expect(await worker.offlineStatus()).toMatchObject({
      ready: false, coreReady: false,
    });
  });

  it("checks the static cache inventory once without reading each bundled Response", async () => {
    const { worker } = recoverableWorker([]);
    expect(await worker.offlineStatus()).toMatchObject({ ready: true, businessesReady: true });
    expect(worker.cache.keys).toHaveBeenCalledTimes(1);
    const individuallyReadStaticFiles = worker.cache.match.mock.calls.filter(([asset]) =>
      asset === "./assets/installed.js" || asset === "./assets/business.js");
    expect(individuallyReadStaticFiles).toHaveLength(0);
  });

  it("finds missing chunks from the inventory and verifies them after recovery", async () => {
    const { worker, saved } = recoverableWorker(["./assets/installed.js"]);
    expect(await worker.offlineStatus()).toMatchObject({ ready: false });
    worker.fetch.mockResolvedValue(new Response("installed code", { headers: { "Content-Type": "text/javascript" } }));
    expect(await worker.restoreOfflinePackage()).toMatchObject({ ready: true });
    expect(worker.cache.keys).toHaveBeenCalledTimes(3); // before, restore, after
    expect(saved.has("./assets/installed.js")).toBe(true);
    expect(worker.fetch).toHaveBeenCalledTimes(1);
  });

  it("bounds offline installation downloads and waits for every asset", async () => {
    const worker = loadWorker();
    let pending = 0;
    let peak = 0;
    const saved: string[] = [];
    const cache = { addAll: vi.fn(async (requests: Request[]) => {
      pending += requests.length;
      peak = Math.max(peak, pending);
      await Promise.resolve();
      saved.push(...requests.map(request => request.url));
      pending -= requests.length;
    }) };
    const assets = Array.from({ length: 11 }, (_, index) => `./assets/part-${index}.js`);
    await worker.precacheFresh(cache, assets);
    expect(peak).toBeLessThanOrEqual(3);
    expect(saved).toEqual(assets.map(asset => new URL(asset, worker.self.registration.scope).href));
    cache.addAll.mockRejectedValueOnce(new Error("network"));
    await expect(worker.precacheFresh(cache, assets)).rejects.toThrow("network");
  });
  it("installs route chunks and ANP but defers the heavy map snapshots", async () => {
    const worker = loadWorker();
    const saved: string[] = [];
    worker.cache.addAll = vi.fn(async (requests: Request[]) => {
      saved.push(...requests.map(request => request.url));
    });
    worker.fetch.mockImplementation(async (input: string | Request) => {
      const url = typeof input === "string" ? input : input.url;
      if (url.includes("offline-assets.json")) return new Response(JSON.stringify({
        entry: { file: "assets/main.js" }, stations: { file: "assets/stations.js" },
      }));
      return new Response('<link href="./favicon.svg"><script type="module" src="./assets/main.js"></script><script src="./assets/html-only.js"></script>');
    });
    const install = worker.self.addEventListener.mock.calls.find((call: any[]) => call[0] === "install")[1];
    let completion!: Promise<unknown>;
    install({ waitUntil: (promise: Promise<unknown>) => { completion = promise; } });
    await completion;
    // Resolve relative manifest entries and absolute HTML references to one request.
    expect(new Set(saved).size).toBe(saved.length);
    for (const path of ["", "index.html", "404.html"]) {
      expect(saved).not.toContain(new URL(path, worker.self.registration.scope).href);
      expect(worker.cache.put).toHaveBeenCalledWith("./" + path, expect.any(Response));
    }
    for (const path of ["assets/main.js", "assets/html-only.js", "favicon.svg", "assets/stations.js", "data/aguas-lindas-anp.json", "data/aguas-lindas-anp-precos.json"])
      expect(saved).toContain(new URL(path, worker.self.registration.scope).href);
    for (const path of ["data/aguas-lindas-offline-map.json", "data/aguas-lindas-city-atlas.json"])
      expect(saved).not.toContain(new URL(path, worker.self.registration.scope).href);
  });
  it("registers lifecycle handlers", () => {
    const worker = loadWorker();
    expect(worker.self.addEventListener.mock.calls.map((call: any[]) => call[0])).toEqual(["install", "activate", "message", "fetch"]);
  });
  it("collects manifest assets relative to the hosted site", () => {
    const worker = loadWorker();
    expect(Array.from(worker.collectManifestAssets({ entry: { file: "/assets/main.js", css: ["/assets/main.css"], dynamicImports: ["page"] }, page: { file: "assets/page.js" } }))).toEqual(["./assets/main.js", "./assets/main.css", "./assets/page.js"]);
  });
  it("terminates with cyclic bundled imports", () => {
    const worker = loadWorker();
    expect(Array.from(worker.collectManifestAssets({ main: { file: "assets/main.js", imports: ["shared"] }, shared: { file: "assets/shared.js", imports: ["main"] } }))).toEqual(["./assets/main.js", "./assets/shared.js"]);
  });
  it("returns an HTTP response when neither network nor cache has an asset", async () => {
    const worker = loadWorker();
    expect((await worker.staleWhileRevalidate(new Request("https://example.com/missing.js"), "static")).status).toBe(504);
  });
  it("keeps assets available when cached Origin headers differ", async () => {
    const cached = new Response("saved asset");
    const worker = loadWorker(cached);
    expect(await worker.staleWhileRevalidate(new Request("https://example.com/main.js"), "static")).toBe(cached);
  });
  it("uses the saved snapshot when its server returns 503", async () => {
    const cached = new Response("saved data");
    const worker = loadWorker(cached);
    worker.fetch.mockResolvedValue(new Response("unavailable", { status: 503 }));
    expect(await worker.networkFirst(new Request("https://example.com/data/test.json"), "data")).toBe(cached);
  });
  it("keeps network data usable if storage is full", async () => {
    const worker = loadWorker();
    const response = new Response("online data");
    worker.fetch.mockResolvedValue(response);
    worker.cache.put.mockRejectedValue(new Error("QuotaExceededError"));
    expect(await worker.networkFirst(new Request("https://example.com/data/test.json"), "data")).toBe(response);
  });
  it("never intercepts private API requests", () => {
    const worker = loadWorker();
    const handler = worker.self.addEventListener.mock.calls.find((call: any[]) => call[0] === "fetch")[1];
    const respondWith = vi.fn();
    handler({ request: new Request("https://example.com/trajeto-web/api/trpc/auth.me"), respondWith });
    expect(respondWith).not.toHaveBeenCalled();
  });
  it("does not intercept public OpenStreetMap tile requests", () => {
    const worker = loadWorker();
    const handler = worker.self.addEventListener.mock.calls.find((call: any[]) => call[0] === "fetch")[1];
    const respondWith = vi.fn();
    handler({
      request: new Request("https://tile.openstreetmap.org/13/2997/4790.png"),
      respondWith,
    });
    expect(respondWith).not.toHaveBeenCalled();
  });
  it("cleans only previous cache versions inside this app's scope", async () => {
    const worker = loadWorker();
    worker.caches.keys.mockResolvedValue(["other-app-cache", "trajeto-%2Fother%2F-v18-static", "trajeto-%2Ftrajeto-web%2F-v19-static", "trajeto-%2Ftrajeto-web%2F-v22-static", "trajeto-%2Ftrajeto-web%2F-v22-map", "trajeto-%2Ftrajeto-web%2F-v23-static", "trajeto-%2Ftrajeto-web%2F-v24-static"]);
    const handler = worker.self.addEventListener.mock.calls.find((call: any[]) => call[0] === "activate")[1];
    let completion: Promise<unknown>;
    handler({ waitUntil: (promise: Promise<unknown>) => { completion = promise; } });
    await completion!;
    expect(worker.caches.delete.mock.calls).toEqual([
      ["trajeto-%2Ftrajeto-web%2F-v19-static"],
      ["trajeto-%2Ftrajeto-web%2F-v22-static"],
      ["trajeto-%2Ftrajeto-web%2F-v22-map"],
      ["trajeto-%2Ftrajeto-web%2F-v23-static"],
      ["trajeto-%2Ftrajeto-web%2F-v24-static"],
    ]);
  });
  it("takes control while old cache cleanup is pending", async () => {
    const worker = loadWorker();
    let finishCleanup!: (keys: string[]) => void;
    worker.caches.keys.mockImplementation(() => new Promise<string[]>(resolve => { finishCleanup = resolve; }));
    const handler = worker.self.addEventListener.mock.calls.find((call: any[]) => call[0] === "activate")[1];
    let completion!: Promise<unknown>;
    handler({ waitUntil: (promise: Promise<unknown>) => { completion = promise; } });
    expect(worker.self.clients.claim).toHaveBeenCalledOnce();
    finishCleanup([]);
    await completion;
  });
  it("does not announce readiness with a partial offline package", async () => {
    expect(await loadWorker().offlineStatus()).toEqual({ ready: false });
  });
  it("pins the complete installed shell while a new deployment awaits acceptance", async () => {
    const worker = loadWorker(new Response('<script src="./assets/installed.js"></script>'));
    worker.fetch.mockResolvedValue(new Response('<script src="./assets/not-saved.js"></script>'));
    const request = new Request("https://example.com/trajeto-web/servicos?salvos=1");
    expect(await (await worker.appNavigation(request)).clone().text()).toContain("installed.js");
    expect(worker.fetch).not.toHaveBeenCalled();
    expect(worker.cache.put).not.toHaveBeenCalled();
    worker.fetch.mockRejectedValue(new Error("offline"));
    expect(await (await worker.appNavigation(request)).clone().text()).toContain("installed.js");
  });
  it("does not cache a live document into an incomplete older build", async () => {
    const worker = loadWorker();
    worker.fetch.mockResolvedValue(new Response("new live document"));
    expect(await (await worker.appNavigation(new Request("https://example.com/trajeto-web/"))).text()).toBe("new live document");
    expect(worker.cache.put).not.toHaveBeenCalled();
  });
  it("restores a missing route chunk and confirms the complete package", async () => {
    const { worker } = recoverableWorker(["./assets/installed.js"]);
    expect((await worker.offlineStatus()).ready).toBe(false);
    worker.fetch.mockResolvedValue(new Response("installed code", { headers: { "Content-Type": "text/javascript" } }));
    expect((await worker.restoreOfflinePackage()).ready).toBe(true);
    expect(worker.fetch).toHaveBeenCalledTimes(1);
    expect(worker.fetch.mock.calls[0][0].url).toBe("https://example.com/trajeto-web/assets/installed.js");
  });
  it("rejects an HTML fallback when an old chunk was removed by deployment", async () => {
    const { worker, saved } = recoverableWorker(["./assets/installed.js"]);
    worker.fetch.mockResolvedValue(new Response("new HTML", { headers: { "Content-Type": "text/html" } }));
    expect(await worker.restoreOfflinePackage()).toMatchObject({ ready: false, coreReady: false, reason: "update" });
    expect(saved.has("./assets/installed.js")).toBe(false);
    expect(worker.fetch).toHaveBeenCalledTimes(1); // Never retry a removed build's HTML fallback.
  });
  it("never fetches a newer manifest into the installed package", async () => {
    const { worker } = recoverableWorker(["./offline-assets.json"]);
    expect(await worker.restoreOfflinePackage()).toEqual({ ready: false, reason: "update" });
    expect(worker.fetch).not.toHaveBeenCalled();
  });
  it("recovers the installed document from its saved fallback without mixing versions", async () => {
    const { worker, saved } = recoverableWorker(["./index.html"]);
    expect((await worker.restoreOfflinePackage()).ready).toBe(true);
    expect(await saved.get("./index.html")!.text()).toContain("installed.js");
    expect(worker.fetch).not.toHaveBeenCalled();
  });
  it("reports a full cache without claiming the download was saved", async () => {
    const { worker } = recoverableWorker(["./assets/installed.js"]);
    worker.fetch.mockResolvedValue(new Response("installed code", { headers: { "Content-Type": "text/javascript" } }));
    worker.cache.put.mockRejectedValue(Object.assign(new Error("Full"), { name: "QuotaExceededError" }));
    expect(await worker.restoreOfflinePackage()).toMatchObject({ ready: false, coreReady: false, reason: "storage" });
  });
  it("keeps verified essential access visible if a commercial download loses connection", async () => {
    const { worker, saved } = recoverableWorker(["./assets/business.js"]);
    const priorMatch = worker.cache.match.getMockImplementation()!;
    worker.cache.match.mockImplementation(async (request: string | Request, options?: CacheQueryOptions) => {
      if (request === "./offline-assets.json") return new Response(JSON.stringify({
        main: { file: "assets/installed.js" },
        business: { src: "src/data/businesses/part-00.json", file: "assets/business.js" },
      }));
      return priorMatch(request, options);
    });
    expect(await worker.offlineStatus()).toMatchObject({
      ready: false, coreReady: true, businessesReady: false,
    });
    worker.fetch.mockRejectedValue(new Error("network unavailable"));
    expect(await worker.restoreOfflinePackage()).toMatchObject({
      ready: false, coreReady: true, businessesReady: false, reason: "connection",
    });
    expect(saved.has("./assets/business.js")).toBe(false);
    expect(worker.fetch).toHaveBeenCalledTimes(2); // bounded retry
  });

  it("preserves a prepared essential core when optional downloads exceed storage quota", async () => {
    const { worker } = recoverableWorker(["./assets/business.js"]);
    const priorMatch = worker.cache.match.getMockImplementation()!;
    worker.cache.match.mockImplementation(async (request: string | Request, options?: CacheQueryOptions) => {
      if (request === "./offline-assets.json") return new Response(JSON.stringify({
        main: { file: "assets/installed.js" },
        business: { src: "src/data/businesses/part-00.json", file: "assets/business.js" },
      }));
      return priorMatch(request, options);
    });
    worker.fetch.mockResolvedValue(new Response("business code", {
      headers: { "Content-Type": "text/javascript" },
    }));
    worker.cache.put.mockRejectedValue(Object.assign(new Error("Full"), { name: "QuotaExceededError" }));
    expect(await worker.restoreOfflinePackage()).toMatchObject({
      ready: false, coreReady: true, businessesReady: false, reason: "storage",
    });
  });

  it("keeps the refreshed document with its new assets when the HTTP cache has an older shell", async () => {
    const worker = loadWorker();
    const stored = new Map<string, Response>();
    const key = (request: string | Request) => new URL(typeof request === "string" ? request : request.url, worker.self.registration.scope).href;
    const fresh = '<html><script src="./assets/new-build.js"></script></html>';
    const addAll = vi.fn(async (requests: Array<string | Request>) => {
      for (const request of requests) stored.set(key(request), new Response("old cached document"));
    });
    worker.caches.open.mockResolvedValue({
      addAll,
      put: async (request: string | Request, response: Response) => { stored.set(key(request), response); },
      match: async (request: string | Request) => stored.get(key(request))?.clone(),
    });
    worker.fetch.mockImplementation(async (url: string) => url.includes("offline-assets.json")
      ? new Response(JSON.stringify({ main: { file: "assets/new-build.js" } }))
      : new Response(fresh, { headers: { "Content-Type": "text/html" } }));
    const install = worker.self.addEventListener.mock.calls.find((call: any[]) => call[0] === "install")[1];
    let completion: Promise<unknown>;
    install({ waitUntil: (promise: Promise<unknown>) => { completion = promise; } });
    await completion!;
    worker.fetch.mockRejectedValue(new Error("offline"));
    for (const path of ["", "index.html", "servicos?salvos=1"]) {
      const response = await worker.appNavigation(new Request(worker.self.registration.scope + path));
      expect(await response.text()).toBe(fresh);
    }
  });
});

it("includes the local street map in offline readiness and recovery", async () => {
  const { worker, saved } = recoverableWorker(["./data/aguas-lindas-offline-map.json"]);
  expect(await worker.offlineStatus()).toMatchObject({ ready: false });
  worker.fetch.mockResolvedValue(new Response("{}", { headers: { "Content-Type": "application/json" } }));
  expect(await worker.restoreOfflinePackage()).toMatchObject({ ready: true });
  expect(saved.has("./data/aguas-lindas-offline-map.json")).toBe(true);
});


it("does not report a cached HTML fallback as an offline snapshot and repairs it", async () => {
  const { worker, saved } = recoverableWorker([]);
  const originalMatch = worker.cache.match.getMockImplementation()!;
  const atlas = "./data/aguas-lindas-city-atlas.json";
  worker.cache.match.mockImplementation(async (request: string | Request, options?: CacheQueryOptions) => {
    if (request === atlas && !saved.has(atlas)) {
      return new Response("<html>Not a JSON snapshot</html>", {
        headers: { "Content-Type": "text/html" },
      });
    }
    return originalMatch(request, options);
  });

  expect(await worker.offlineStatus()).toMatchObject({ ready: false });
  worker.fetch.mockResolvedValue(new Response("{}", { headers: { "Content-Type": "application/json" } }));
  expect(await worker.restoreOfflinePackage()).toMatchObject({ ready: true });
  expect(worker.fetch).toHaveBeenCalledTimes(1);
  expect(worker.fetch.mock.calls[0][0].url).toContain("aguas-lindas-city-atlas.json");
  expect(saved.has(atlas)).toBe(true);
});


it("serves installed snapshots immediately without a network request", async () => {
  const cached = new Response('{"version":"installed"}');
  const worker = loadWorker(cached);
  expect(await worker.installedSnapshot("./data/aguas-lindas-city-atlas.json")).toBe(cached);
  expect(worker.fetch).not.toHaveBeenCalled();
});

it("uses the installed snapshot for query URLs instead of mixing live data", async () => {
  const worker = loadWorker(new Response('{"version":"installed"}'));
  const handler = worker.self.addEventListener.mock.calls.find((call: any[]) => call[0] === "fetch")[1];
  let response!: Promise<Response>;
  handler({ request: new Request("https://example.com/trajeto-web/data/aguas-lindas-city-atlas.json?v=new"), respondWith: (value: Promise<Response>) => { response = value; } });
  expect(await (await response).text()).toContain("installed");
  expect(worker.fetch).not.toHaveBeenCalled();
});

it("refreshes previously prepared map snapshots before an update retires old caches", async () => {
  const worker = loadWorker();
  const oldKey = "trajeto-%2Ftrajeto-web%2F-v28-previous-data";
  worker.caches.keys.mockResolvedValue(["other-app-data", oldKey]);
  worker.caches.open.mockResolvedValue({ match: vi.fn(async () => new Response("old snapshot")) });
  const addAll = vi.fn(async (_requests: Request[]) => undefined);
  await worker.preservePreparedSnapshots({ addAll });
  expect(worker.caches.open).toHaveBeenCalledTimes(1);
  expect(worker.caches.open).toHaveBeenCalledWith(oldKey);
  expect(addAll.mock.calls.flatMap(call => call[0].map(request => new URL(request.url).pathname))).toEqual([
    "/trajeto-web/data/aguas-lindas-offline-map.json", "/trajeto-web/data/aguas-lindas-city-atlas.json",
  ]);
  expect(worker.caches.delete).not.toHaveBeenCalled();
  addAll.mockRejectedValueOnce(new Error("network"));
  await expect(worker.preservePreparedSnapshots({ addAll })).rejects.toThrow("network");
  expect(worker.caches.delete).not.toHaveBeenCalled();
});

it("keeps fresh and partially prepared installations lightweight", async () => {
  const worker = loadWorker();
  const addAll = vi.fn();
  await worker.preservePreparedSnapshots({ addAll });
  expect(addAll).not.toHaveBeenCalled();
  worker.caches.keys.mockResolvedValue(["trajeto-%2Ftrajeto-web%2F-v28-previous-data"]);
  worker.caches.open.mockResolvedValue({ match: vi.fn(async (path: string) => path.includes("atlas") ? undefined : new Response("map")) });
  await worker.preservePreparedSnapshots({ addAll });
  expect(addAll).not.toHaveBeenCalled();
});

it("serves installed static assets without repeated network downloads", async () => {
  const cached = new Response("installed code");
  const worker = loadWorker(cached);
  const handler = worker.self.addEventListener.mock.calls.find((call: any[]) => call[0] === "fetch")[1];
  let response!: Promise<Response>;
  handler({ request: new Request("https://example.com/trajeto-web/assets/installed.js"), respondWith: (value: Promise<Response>) => { response = value; }, waitUntil: vi.fn() });
  expect(await response).toBe(cached);
  expect(worker.fetch).not.toHaveBeenCalled();
});

it("does not replace installed HTML after a direct document fetch", async () => {
  const cached = new Response("installed document");
  const worker = loadWorker(cached);
  worker.fetch.mockResolvedValue(new Response("new incompatible document"));
  const handler = worker.self.addEventListener.mock.calls.find((call: any[]) => call[0] === "fetch")[1];
  let response!: Promise<Response>;
  handler({ request: new Request("https://example.com/trajeto-web/index.html"), respondWith: (value: Promise<Response>) => { response = value; }, waitUntil: vi.fn() });
  expect(await response).toBe(cached);
  expect(worker.fetch).not.toHaveBeenCalled();
  expect(worker.cache.put).not.toHaveBeenCalled();
});

it("excludes only commercial data from installation while retaining shared dependencies", () => {
  const worker = loadWorker();
  const manifest = {
    main: { file: "assets/main.js", dynamicImports: ["business", "stations"] },
    business: { src: "src/data/businesses/part-00.json", file: "assets/business.js" },
    stations: { file: "assets/stations.js", imports: ["shared"] },
    shared: { file: "assets/shared.js" },
  };
  expect(Array.from(worker.collectManifestAssets(manifest, false))).toEqual([
    "./assets/main.js", "./assets/stations.js", "./assets/shared.js",
  ]);
  expect(Array.from(worker.collectManifestAssets(manifest))).toContain("./assets/business.js");
});

it("keeps commercial readiness false until explicit preparation commits every part", async () => {
  const { worker, saved } = recoverableWorker(["./assets/business.js"]);
  const match = worker.cache.match.getMockImplementation()!;
  worker.cache.match.mockImplementation(async (request: string | Request, options?: CacheQueryOptions) => {
    if (request === "./offline-assets.json") return new Response(JSON.stringify({
      main: { file: "assets/installed.js" },
      business: { src: "src/data/businesses/part-00.json", file: "assets/business.js" },
    }));
    return match(request, options);
  });
  expect(await worker.offlineStatus()).toMatchObject({ ready: false, businessesReady: false });
  worker.fetch.mockResolvedValue(new Response("business code", { headers: { "Content-Type": "text/javascript" } }));
  expect(await worker.restoreOfflinePackage()).toMatchObject({ ready: true, businessesReady: true });
  expect(saved.has("./assets/business.js")).toBe(true);
});

it("refreshes a previously prepared commercial catalog before retiring its old build", async () => {
  const worker = loadWorker();
  worker.caches.keys.mockResolvedValue(["trajeto-%2Ftrajeto-web%2F-v28-static"]);
  worker.caches.open.mockResolvedValue({ match: vi.fn(async (asset: string) =>
    asset === "./offline-assets.json" ? new Response(JSON.stringify({
      business: { src: "src/data/businesses/part-00.json", file: "assets/old-business.js" },
    })) : new Response("old business")
  ) });
  const addAll = vi.fn(async (_requests: Request[]) => undefined);
  const manifest = {
    main: { file: "assets/main.js" },
    business: { src: "src/data/businesses/part-00.json", file: "assets/new-business.js" },
  };
  await worker.preservePreparedBusinesses({ addAll }, manifest);
  expect(addAll.mock.calls.flatMap(call => call[0].map(request => new URL(request.url).pathname))).toEqual([
    "/trajeto-web/assets/new-business.js",
  ]);
  addAll.mockRejectedValueOnce(new Error("offline"));
  await expect(worker.preservePreparedBusinesses({ addAll }, manifest)).rejects.toThrow("offline");
  expect(worker.caches.delete).not.toHaveBeenCalled();
});
