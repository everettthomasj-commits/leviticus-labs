// Leviticus Labs service worker. Only page loads are touched: when Harness is not answering yet (starting up,
// restarting), show a branded "starting" screen that retries by itself, instead of Chrome's
// "localhost refused to connect" error page. Everything else goes straight to the network.
const STARTING = `<!doctype html><meta charset="utf-8"><title>Leviticus Labs</title>
<meta name="theme-color" content="#000000">
<style>
  html, body { margin: 0; height: 100%; background: #000; color: #a1a1aa; font: 500 14px system-ui, sans-serif; }
  body { display: grid; place-content: center; justify-items: center; gap: 18px; }
  .mark { width: 44px; height: 44px; border-radius: 12px; background: conic-gradient(from 200deg, #fff, #71717a, #fff);
          box-shadow: inset 0 0 0 8px #000; animation: pulse 1.4s ease-in-out infinite; }
  @keyframes pulse { 50% { opacity: .45; } }
  @media (prefers-reduced-motion: reduce) { .mark { animation: none; } }
</style>
<div class="mark" aria-hidden="true"></div><div role="status">Starting Leviticus Labs…</div>
<script>
  // Reload as soon as Harness answers (any HTTP status means it is up).
  const tryAgain = () => fetch('/', { cache: 'no-store' }).then(() => location.reload(), () => setTimeout(tryAgain, 700));
  setTimeout(tryAgain, 700);
</script>`;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.mode !== 'navigate') return;
  e.respondWith(fetch(e.request).catch(() => new Response(STARTING, { headers: { 'content-type': 'text/html; charset=utf-8' } })));
});
