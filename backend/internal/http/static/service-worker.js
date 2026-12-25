const CACHE_NAME = "queue-up-pwa-v18";
const APP_SHELL = [
  "/app/",
  "/app/stories.json",
  "/app/interviews.json",
  "/app/interview.js",
  "/app/runner.js",
  "/app/micropython.mjs",
  "/app/micropython-settrace.wasm",
  "/app/micropython-LICENSE.txt",
  "/app/styles.css",
  "/app/app.js",
  "/app/sync.js",
  "/app/manifest.webmanifest",
  "/app/icon.svg",
  "/app/commute.webp",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME)
    .then(cache => cache.addAll(APP_SHELL.map(path => new Request(path, {cache:"reload"}))))
    .then(async () => {
      const cache=await caches.open(CACHE_NAME);
      const html=await cache.match("/app/");
      if(!html || !(await html.text()).includes('id="submissionForm"')) throw Error("Incomplete Queue update");
      return self.skipWaiting();
    }));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key.startsWith("queue-up-pwa-") && key !== CACHE_NAME).map((key) => caches.delete(key)))
    )
    .then(async () => {
      const oldTabs = await self.clients.matchAll({type:"window"});
      await self.clients.claim();
      await Promise.allSettled(oldTabs.filter(tab => new URL(tab.url).hash === "#queue")
        .map(tab => tab.navigate(tab.url.split("#")[0] + "#queue")));
    })
  );
});

// The browser can reclaim individual entries under storage pressure.
self.addEventListener("message", event => {
  if (event.data?.type === "queue-version") {
    event.ports[0]?.postMessage(CACHE_NAME);
    return;
  }
  if (event.data?.type !== "check-pack" || !event.ports[0]) return;
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    const entries = await cache.keys();
    const cached = new Set(entries.map(entry => new URL(entry.url).pathname));
    const missing = APP_SHELL.filter(path => !cached.has(path));
    if (missing.length && event.data.repair) await cache.addAll(missing);
    return !missing.length || event.data.repair;
  })().catch(() => false).then(ready => event.ports[0].postMessage({ready})));
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || event.request.method !== "GET" || !APP_SHELL.includes(url.pathname)) return;
  event.respondWith(
    caches.open(CACHE_NAME).then(cache => cache.match(url.pathname)).then(cached => cached || fetch(event.request))
  );
});

self.addEventListener("push", (event) => {
  const data = event.data ? event.data.json() : {};
  const title = data.title || "Queue Up";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || "Your queue is ready.",
      tag: data.tag || "queue-up",
      badge: "/app/icon.svg",
      icon: "/app/icon.svg",
      data: {
        url: data.url || "/app/",
      },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetURL = new URL(event.notification.data?.url || "/app/", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url === targetURL && "focus" in client) {
          return client.focus();
        }
      }
      return self.clients.openWindow(targetURL);
    })
  );
});
