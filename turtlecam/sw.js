// 거북목 블랙박스 (TurtleCam · 잘 움직이기) — 서비스 워커 (앱 셸 오프라인 캐시)
// 카메라·사진·각도 계산은 전부 브라우저 안에서 처리하고 서버로 아무것도 보내지 않는다.
const CACHE = 'turtlecam-shell-v1';
const ASSETS = [
  './',
  './index.html',
  './css/app.css',
  './js/turtlecalc.js',
  './js/turtlepose.js',
  './js/app.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // CDN(폰트·MediaPipe 등)은 브라우저에 맡긴다.
  if (url.origin !== location.origin) return;

  // 페이지 이동: 네트워크 우선 → 실패 시 캐시된 index.html
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('./index.html', copy));
          return res;
        })
        .catch(() => caches.match('./index.html', { ignoreSearch: true }))
    );
    return;
  }

  // 정적 파일: 네트워크 우선 → 오프라인일 때만 캐시
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }))
  );
});
