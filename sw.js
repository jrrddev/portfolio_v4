// Service worker for offline caching
const CACHE_VERSION = 'jrrd-portfolio-v33';

const PRECACHE_ASSETS = [
    './',
    './index.html',
    './css/style.css?v=9',
    './css/records.css?v=4',
    './css/interactive.css?v=18',
    './css/chatbot.css?v=8',
    './js/soundpacks.js?v=9',
    './js/core.js',
    './js/terrain.js',
    './js/skills-icons.js',
    './js/skills-3d.js',
    './js/content.js',
    './js/command-palette.js',
    './js/scroll.js',
    './js/scrollbar.js',
    './js/horizon.js',
    './js/main.js?v=19',
    './js/chatbot.js?v=9',
    './fonts/barlow-condensed-700.woff2',
    './fonts/barlow-condensed-800.woff2',
    './fonts/dm-sans-variable.woff2',
    './images/jared-verana.webp',
    './images/jared-chibi.webp',
    './images/chibi/wave.webp',
    './images/chibi/laugh.webp',
    './images/chibi/surprised.webp',
    './images/chibi/smirk.webp',
    './images/chibi/excited.webp',
    './images/chibi/cozy.webp',
    './images/chibi/thinking.webp',
    './images/chibi/wink.webp',
    './images/chibi/sad.webp',
    './images/dalina.webp',
    './images/ifind.webp',
    './images/quicksnap.webp',
    './images/bakalsnap.webp',
    './images/a1tracker.webp',
    './images/alterego.webp',
    './images/baud.webp',
    './images/intechgrity.webp',
    './images/ishelf.webp'
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_VERSION)
            .then((cache) => cache.addAll(PRECACHE_ASSETS))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(
                keys
                    .filter((key) => key !== CACHE_VERSION)
                    .map((key) => caches.delete(key))
            ))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const { request } = event;
    if (request.method !== 'GET') return;

    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return;
    if (url.pathname.startsWith('/api/')) return;

    // Network-first for HTML, CSS, and JS
    if (
        request.mode === 'navigate' ||
        (request.headers.get('accept') || '').includes('text/html') ||
        url.pathname.startsWith('/css/') ||
        url.pathname.startsWith('/js/')
    ) {
        event.respondWith(
            fetch(request, { cache: 'no-cache' })
                .then((response) => {
                    if (response && response.ok) {
                        const copy = response.clone();
                        caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy));
                    }
                    return response;
                })
                .catch(() => caches.match(request).then((cached) => cached || caches.match('./index.html')))
        );
        return;
    }

    // Stale-while-revalidate for images and fonts
    event.respondWith(
        caches.match(request).then((cached) => {
            const networkFetch = fetch(request)
                .then((response) => {
                    if (response && response.ok) {
                        const copy = response.clone();
                        caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy));
                    }
                    return response;
                })
                .catch(() => cached);

            return cached || networkFetch;
        })
    );
});

