// Website version only: tells you when there is a new version, and installs it when you press the button.
(() => {
  const mine = Number(document.querySelector('meta[name=zv]')?.content) || 0, $ = i => document.getElementById(i); let newest = mine, going = false, lastLook = 0;
  const bar = document.createElement('div'); bar.id = 'upd'; bar.hidden = true; bar.setAttribute('role', 'status'); bar.innerHTML = '<span><b>New version ready</b></span><button data-upd="go">Update</button>'; document.body.append(bar); const place = () => { const home = document.querySelector('#gate[open]') || document.body; if (bar.parentNode !== home) home.append(bar); }; setInterval(() => { if (!bar.hidden) place(); }, 500);
  const box = document.createElement('div'); box.innerHTML = `<h2>Updates</h2><p class="note" id="updT" role="status">You have version ${mine}.</p><button class="alt" data-upd="look">Check for updates</button>`; (document.querySelector('[data-fold=closet]')?.parentNode || $('closet')).after(box);
  const say = t => { $('updT').textContent = t; };
  async function look() { // the version number lives in sw.js, which is always read fresh from the internet
    lastLook = Date.now(); const r = await fetch('sw.js?t=' + Date.now(), { cache: 'no-store' }); if (!r.ok) throw 0; newest = Number(/zugzwang-(\d+)/.exec(await r.text())?.[1]) || mine; if (newest > mine) { place(); bar.hidden = false; say('A new version is ready.'); box.querySelector('button').textContent = 'Update'; } return newest > mine;
  }
  const wait = ms => new Promise(r => setTimeout(r, ms)), quiet = () => { if (!going && !document.hidden && Date.now() - lastLook > 60000) look().catch(() => {}); };
  async function update() {
    if (going) return; going = true; const bs = document.querySelectorAll('[data-upd]'), label = t => bs.forEach(b => { b.textContent = t; b.disabled = true; }); label('Updating…'); say('Getting the new version. This can take a few seconds.');
    try {
      if (!navigator.onLine) throw 'off'; const want = 'zugzwang-' + newest, sw = navigator.serviceWorker, reg = sw && await sw.getRegistration(); let ok = false;
      if (reg) { await reg.update().catch(() => {}); for (let i = 0; i < 100 && !ok; i++) { const w = reg.installing || reg.waiting; ok = !w && reg.active?.state === 'activated' && (await caches.keys()).includes(want); if (!ok) { if (!w && i > 12) break; await wait(300); } } }
      if (!ok) { // the normal way did not finish: clear the old copy and take everything fresh
        const t = await (await fetch('index.html?t=' + Date.now(), { cache: 'no-store' })).text(); if (!t.includes(`name="zv" content="${newest}"`)) throw 'soon';
        if (reg) await reg.unregister(); for (const k of await caches.keys()) if (k.startsWith('zugzwang-')) await caches.delete(k); await Promise.all(['./', 'engine.js', 'site.js', 'supabase.js', 'update.js', 'three/path3d.js', 'puzzles.csv'].map(f => fetch(f, { cache: 'reload' })));
      }
      location.reload();
    } catch (e) { going = false; bs.forEach(b => { b.textContent = 'Update'; b.disabled = false; }); say(e === 'soon' ? 'The new version is still being put online. Try again in a minute.' : 'No connection. Try again when you are online.'); bar.querySelector('span').textContent = e === 'soon' ? 'Almost ready, try in a minute' : 'No connection, try again'; }
  }
  document.addEventListener('click', async e => {
    const a = e.target.closest('[data-upd]')?.dataset.upd; if (!a) return; if (a === 'go' || newest > mine) return update();
    say('Checking…'); try { if (!await look()) say(`You have the newest version (${mine}).`); } catch { say('No connection. Try again when you are online.'); }
  });
  setTimeout(quiet, 4000); setInterval(quiet, 600000); document.addEventListener('visibilitychange', quiet); addEventListener('online', quiet);
})();
