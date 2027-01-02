// 오프라인 캐시: 페이지·라이브러리·본 지도 타일을 저장해 인터넷 없이도 열리게
const V = "bi2027-v1";
const CORE = ["./", "./index.html", "./routes.js", "./manifest.json", "./icon.svg"];
const CDN = [
  "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css",
  "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js",
  "https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css"
];
const TILE_MAX = 800;

const isTile = u => u.hostname === "tile.openstreetmap.org";
const isCdn = u => u.hostname === "unpkg.com" || u.hostname === "cdn.jsdelivr.net";

async function put(url) {
  const c = await caches.open(V);
  if (await c.match(url)) return;
  try {
    const r = await fetch(url, { mode: "cors" });
    if (r.ok) await c.put(url, r);
  } catch (e) {}
}

self.addEventListener("install", e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(CORE)).then(() => Promise.all(CDN.map(put))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

// 페이지가 이미 불러온 타일·폰트 주소를 보내오면 저장 (첫 방문 땐 SW가 늦게 켜져서)
self.addEventListener("message", e => {
  if (e.data && e.data.urls) {
    e.waitUntil(Promise.all(e.data.urls.map(put)).then(trimTiles).then(() => e.source && e.source.postMessage({ cached: true })));
  }
});

async function trimTiles() {
  const c = await caches.open(V);
  const ks = (await c.keys()).filter(r => isTile(new URL(r.url)));
  for (let i = 0; i < ks.length - TILE_MAX; i++) await c.delete(ks[i]);
}

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const u = new URL(req.url);

  // 내 페이지: 인터넷 되면 최신, 안 되면 저장본
  if (u.origin === location.origin) {
    e.respondWith(
      (req.mode === "navigate" ? fetch(req) : fetch(req.url, { cache: "no-cache" })).then(r => { const cp = r.clone(); caches.open(V).then(c => c.put(req, cp)); return r; })
        .catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match("./index.html")))
    );
    return;
  }

  // 라이브러리·폰트·지도 타일: 저장본 우선
  if (isCdn(u) || isTile(u)) {
    e.respondWith(
      caches.match(req.url).then(hit => hit || fetch(req.url, { mode: "cors" }).then(r => {
        if (r.ok) { const cp = r.clone(); caches.open(V).then(c => c.put(req.url, cp)); }
        return r;
      }).catch(() => hit || Response.error()))
    );
  }
});
