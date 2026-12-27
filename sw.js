// Keeps a copy of the whole app so it opens without internet. Change the version when you update any file.
const V = "zugzwang-57", FILES = ["./", "CREDITS.txt", "engine.js", "fonts/block.woff2", "fonts/body.woff2", "fonts/bold.woff2", "fonts/title.woff2", "icons/180.png", "icons/192.png", "icons/512.png", "manifest.webmanifest", "pieces/caliente.json", "pieces/cardinal.json", "pieces/cburnett.json", "pieces/celtic.json", "pieces/cooke.json", "pieces/dubrovny.json", "pieces/gioco.json", "pieces/maestro.json", "pieces/merida.json", "pieces/monarchy.json", "pieces/staunty.json", "pieces/tatiana.json", "pond.webp", "puzzles.csv", "site.js", "supabase.js", "three/LICENSE.txt", "three/RoomEnvironment.js", "three/RoundedBoxGeometry.js", "three/path3d.js", "three/three.module.min.js", "update.js"];
// Every file is checked against the internet first, so an old copy the phone still had can never slip into a new version.
addEventListener('install', e => e.waitUntil((async () => {
  const page = await fetch('./', { cache: 'reload' }); if (!page.ok || !(await page.clone().text()).includes(`name="zv" content="${V.slice(9)}"`)) throw Error('new version is not online yet');
  const c = await caches.open(V); await c.put('./', page); await c.addAll(FILES.filter(f => f !== './').map(f => new Request(f, { cache: 'no-cache' }))); await skipWaiting();
})()));
addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('zugzwang-') && x !== V).map(x => caches.delete(x)))).then(() => clients.claim())));
addEventListener('fetch', e => { if (e.request.method === 'GET' && new URL(e.request.url).origin === location.origin) e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request))); });
