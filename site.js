// Website version only: accounts, friends and live play through Supabase.
// It offers the same few calls the app already uses inside Claude (user, db, room), so the game itself does not change.
(() => {
  const URL_ = 'https://nknkxliamxftzgtopubh.supabase.co', KEY = 'sb_publishable_QEN4BPKUEUkyWELnAGeqLw_DQD8evkN'; // both are made to be public
  if (!window.supabase) return;
  const sb = window.supabase.createClient(URL_, KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }), $ = i => document.getElementById(i);
  const S = window.ZUG_NET = { status: 'wait', email: '', code: '', app: null, plus: false, admin: false }; let uid = null, friends = [], guests = new Set(), cards = {}, subs = [], starting = null;
  const esc = t => String(t ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`), hasToken = () => { try { return Object.keys(localStorage).some(k => /^sb-.*-auth-token$/.test(k)); } catch { return false; } };
  const words = e => { const m = String(e?.message || e || ''); return /invalid login/i.test(m) ? 'That email and password do not match. Forgot it? Ask whoever runs this site to reset it.' : /already registered|already exists/i.test(m) ? 'There is already an account with that email. Try logging in.' : /not confirmed/i.test(m) ? 'This email is not confirmed yet. Open the link in the email from Supabase, then log in.' : /password/i.test(m) && /least|weak|short/i.test(m) ? 'Pick a password with at least 8 characters.' : /rate|too many|seconds/i.test(m) ? 'Too many tries. Wait a minute and try again.' : /fetch|network|load failed/i.test(m) ? 'No connection. Check your internet and try again.' : m || 'Something went wrong. Try again.'; };
  const must = r => { if (r.error) throw r.error; return r.data; };

  // ---- Starting up: are we logged in?
  S.start = () => starting ||= (async () => {
    let s = null; try { s = (await sb.auth.getSession()).data.session; } catch {}
    if (!s) { S.status = hasToken() && !navigator.onLine ? 'away' : 'out'; draw(); greet(); return null; }
    uid = s.user.id; S.email = s.user.email || ''; try { S.code = must(await sb.rpc('my_code')); S.status = 'in'; const mine = sb.rpc('my_plus').then(r => { if (r.error || !r.data) return; S.plus = !!r.data.plus; S.admin = !!r.data.admin; olds(!!r.data.old); draw(); }, () => {}); await Promise.race([mine, new Promise(r => setTimeout(r, 2500))]); try { await sb.realtime?.setAuth?.(); } catch {} } catch (e) { S.status = navigator.onLine && !/fetch|network|load failed/i.test(String(e?.message)) ? 'broken' : 'away'; } draw(); return S.status === 'in' ? uid : null;
  })();
  // ---- The old piece sets. The database only hands them to accounts that were given them; this device keeps a copy so they work offline.
  const OLDS = ['staunty', 'tatiana', 'monarchy', 'cooke', 'gioco', 'maestro', 'merida', 'cardinal', 'dubrovny', 'caliente'], SHELF = 'pawssant-old', shelf = () => window.caches ? caches.open(SHELF).catch(() => null) : Promise.resolve(null);
  const hadOld = () => { try { return !!localStorage.getItem('zugzwang-old'); } catch { return false; } }, dropOld = async () => { try { localStorage.removeItem('zugzwang-old'); } catch {} try { await window.caches?.delete(SHELF); } catch {} };
  S.old = async k => {
    const c = await shelf(), at = `old/${k}.json`, had = await c?.match(at); if (had) return had.json();
    if (!uid) await S.start(); const o = must(await sb.rpc('my_old', { p_name: k })); if (!o) throw Error('not yours'); try { await c?.put(at, new Response(JSON.stringify(o))); } catch {} return o;
  };
  function olds(on) {
    if (on !== hadOld()) { if (on) { try { localStorage.setItem('zugzwang-old', '1'); } catch {} } else dropOld(); S.app?.old?.(on); }
    if (on) (async () => { for (const k of OLDS) await S.old(k); })().catch(() => {});
  }
  S.use = async k => { const id = await S.start(); if (!id) return null; return { user: { id: async () => id }, db, room }[k] || null; };
  addEventListener('online', () => { if (S.status === 'away') { starting = null; S.app?.connect(); } });

  // ---- Saved things: your progress, your card, your friends' cards
  const snap = (id, d) => ({ id, exists: d != null, data: () => d ?? undefined, metadata: { fromCache: false } });
  async function refresh() { if (!uid || S.status !== 'in') return; const rows = must(await sb.from('profiles').select('id, card')); cards = Object.fromEntries(rows.map(r => [r.id, r.card])); friends = rows.map(r => r.id).filter(x => x !== uid); listen(); const s = { docs: rows.map(r => snap(r.id, r.card)) }; subs.forEach(f => f(s)); }
  const soon = (() => { let t = 0; return () => { clearTimeout(t); t = setTimeout(() => refresh().catch(() => {}), 700); }; })();
  setInterval(() => { if (!document.hidden && subs.length) refresh().catch(() => {}); }, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && subs.length) soon(); });
  const db = {
    doc: p => /^players\//.test(p) ? { set: async card => { must(await sb.from('profiles').update({ card, updated_at: new Date().toISOString() }).eq('id', uid)); tap({ beat: Date.now() }); } }
      : { set: async data => { must(await sb.from('saves').upsert({ user_id: uid, data, updated_at: new Date().toISOString() })); }, onSnapshot: (cb, err) => { let on = true; sb.from('saves').select('data').eq('user_id', uid).maybeSingle().then(r => { if (!on) return; r.error ? err?.(r.error) : cb(snap('progress', r.data?.data)); }, e => on && err?.(e)); return () => { on = false; }; } },
    collection: () => ({ limit: () => ({ onSnapshot: (cb, err) => { subs.push(cb); refresh().catch(e => err?.(e)); return () => { subs = subs.filter(f => f !== cb); }; } }) }) };

  // ---- Live: you speak on your own channel and listen on your friends' channels.
  // Who is online goes through presence, which Supabase limits to 5 updates per 30 seconds and then closes the channel.
  // Everything fast (challenges, scores) is broadcast instead, and repeated every second while a battle is on, so a lost message never matters.
  const tabId = Math.random().toString(36).slice(2, 12), chans = {}, heard = {}, beatOf = {}, tries = {}, peerFs = [], connFs = []; let state = {}, live = false, seq = Date.now(), tail = 0, told = '', tellT = 0, calls = [], crowd = '';
  const FRESH = 5000, hot = () => state.b != null || state.inv != null || state.ok != null;
  const channel = id => sb.channel(`live:${id}`, { config: { private: true, broadcast: { self: false, ack: false }, presence: { key: id === uid ? tabId : `ear-${tabId}` } } });
  function setLive(on) { if (on !== live) { live = on; connFs.forEach(f => f(on)); } }
  function listen() {
    if (!room.open || !uid) return; const want = new Set([uid, ...friends, ...guests]);
    for (const id of Object.keys(chans)) if (!want.has(id)) { const c = chans[id]; delete chans[id]; Promise.resolve(sb.removeChannel(c)).catch(() => {}); gather(); }
    for (const id of want) if (!chans[id]) open(id);
  }
  function open(id) {
    const c = chans[id] = channel(id); c.up = false; c.born = Date.now();
    c.on('presence', { event: 'sync' }, () => chans[id] === c && gather()).on('broadcast', { event: 's' }, m => chans[id] === c && hear(id, m?.payload));
    c.subscribe(st => { if (chans[id] !== c) return; c.up = st === 'SUBSCRIBED'; if (c.up) tries[id] = 0; else mend(id, c); if (id !== uid) return; setLive(c.up); if (c.up) { told = ''; shout(); tail = 3; present(); } });
  }
  // a channel that closed or will not open is thrown away and opened again, waiting a little longer each time
  function mend(id, c, now) {
    if (c.mending) return; c.mending = true; const n = tries[id] = (tries[id] || 0) + 1;
    setTimeout(async () => { c.mending = false; if (chans[id] !== c || c.up) return; delete chans[id]; try { await Promise.race([sb.removeChannel(c), new Promise(r => setTimeout(r, 1500))]); } catch {} if (!chans[id]) listen(); }, now ? 0 : Math.min(20000, 700 * 1.7 ** n));
  }
  function wake() { if (!room.open || !uid) return; const lost = sb.realtime?.isConnected && !sb.realtime.isConnected(); for (const [id, c] of Object.entries(chans)) if (lost && Date.now() - c.born > 4000 || !c.up && Date.now() - c.born > 6000) { c.up = false; if (id === uid) setLive(false); mend(id, c, true); } }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(wake, 300); }); addEventListener('online', () => setTimeout(wake, 300));
  function hear(id, m) {
    if (!m || typeof m.k !== 'string' || m.k === tabId || typeof m.s !== 'object' || !m.s) return; const o = heard[m.k]; if (o && (o.id !== id || !(m.n > o.n))) return;
    heard[m.k] = { id, s: m.s, n: Number(m.n) || 0, t: Date.now() }; if (m.s.beat && beatOf[id] !== m.s.beat) { beatOf[id] = m.s.beat; soon(); } gather();
  }
  function gather() {
    const now = Date.now(), out = [], seen = new Set();
    const add = (key, id, pres) => { if (seen.has(key)) return; seen.add(key); const h = heard[key], ok = h && h.id === id && now - h.t < FRESH; if (!ok && (!pres || h?.s.b)) return; const p = ok ? { ...pres, ...h.s } : { ...pres }; if (p.who2) p.who2 = { ...p.who2, id }; out.push({ peer: key, by: id, isMe: id === uid, sameTab: false, kind: 'viewer', guest: false, stranger: id !== uid && !friends.includes(id), presence: p }); };
    out.push({ peer: tabId, by: uid, isMe: true, sameTab: true, kind: 'viewer', guest: false, presence: state });
    for (const id of Object.keys(chans)) { for (const [key, metas] of Object.entries(chans[id].presenceState())) { const m = metas.at(-1); if (m?.s && key !== tabId && !key.startsWith('ear-')) add(key, id, m.s); } for (const key in heard) if (heard[key].id === id) add(key, id, null); }
    const c = out.map(p => p.peer).join(); if (crowd && c !== crowd) soon(); crowd = c; peerFs.forEach(f => f({ peers: out }));
  }
  function shout() { const c = chans[uid]; if (!live || !c?.up) return; try { Promise.resolve(c.send({ type: 'broadcast', event: 's', payload: { k: tabId, s: state, n: ++seq } })).catch(() => {}); } catch {} }
  function present() { // at most 4 in 32 seconds, always ending on the newest
    const c = chans[uid], s = { who2: state.who2 }, j = JSON.stringify(s); if (!live || !c?.up || !state.who2 || j === told) return; const now = Date.now(); calls = calls.filter(t => now - t < 32000); clearTimeout(tellT);
    if (calls.length >= 4) { tellT = setTimeout(present, 32050 - (now - calls[0])); return; } calls.push(now); told = j; Promise.resolve(c.track({ s })).then(r => { if (r && r !== 'ok') { told = ''; clearTimeout(tellT); tellT = setTimeout(present, 9000); } }, () => { told = ''; });
  }
  setInterval(() => { if (!room.open || !uid) return; if (hot() || tail > 0) { tail--; shout(); } let old = false; const now = Date.now(); for (const k in heard) { const age = now - heard[k].t; if (age > 45000) { delete heard[k]; old = true; } else if (age > FRESH && !heard[k].off) heard[k].off = old = true; } if (old) gather(); }, 1000);
  async function tap(p) { state = { ...state }; for (const k in p) p[k] === null ? delete state[k] : state[k] = p[k]; tail = 3; shout(); present(); }
  const room = { open: false, presence: async p => tap(p), onPeers: f => { peerFs.push(f); room.open = true; listen(); }, onConnection: f => { connFs.push(f); if (live) f(true); } };

  // ---- Random opponents: the database pairs two people up, and then they may hear each other for a while
  S.match = { find: async (kind, tc, rating) => must(await sb.rpc('find_match', { p_kind: kind, p_tc: tc || '', p_rating: Math.round(rating) })), stop: () => Promise.resolve(sb.rpc('stop_match')).catch(() => {}), meet: id => { guests.add(id); listen(); }, leave: id => { if (guests.delete(id)) listen(); } };

  // ---- What the Friends page shows around the game's own lists
  let mode = 'up', busy = false;
  const door = () => `<form class="card2 door"><h3>${mode === 'up' ? 'Make an account' : 'Log in'}</h3><p>${mode === 'up' ? 'Save your progress and battle your friends. What you solved here comes with you.' : 'Get your progress and friends back.'}</p>${mode === 'up' ? `<label>Nickname<input name="nick" maxlength="14" autocomplete="nickname" autocapitalize="words" spellcheck="false" value="${esc(S.app?.nick())}" required></label>` : ''}<label>Email<input name="email" type="email" autocomplete="email" autocapitalize="none" spellcheck="false" required></label><label>Password<input name="pass" type="password" autocomplete="${mode === 'up' ? 'new-password' : 'current-password'}" minlength="8" required></label><p class="oops" role="alert" hidden></p><button class="go">${mode === 'up' ? 'Sign up' : 'Log in'}</button><button type="button" class="swap" data-site="swap">${mode === 'up' ? 'I already have an account' : 'I am new here'}</button></form>`;
  // The first thing you see until you log in. The pond keeps loading behind it.
  const gate = document.createElement('dialog'); gate.id = 'gate'; gate.setAttribute('aria-label', 'Log in'); document.body.append(gate);
  const paint = () => { gate.innerHTML = `<div class="in"><div class="logo">${S.app.logo}</div>${S.app.cat()}${door()}<button type="button" class="swap skip" data-site="skip">Play without an account</button></div>`; };
  gate.addEventListener('close', () => { draw(); S.app.home(); });
  async function greet() { if (S.status !== 'out' || !navigator.onLine || gate.open) return; await S.app.intro; if (S.status !== 'out') return; mode = 'in'; paint(); gate.showModal(); document.activeElement?.blur(); draw(); }
  function draw() {
    const el = $('fsite'); if (!el) return; S.app?.refresh(); let h = '';
    if (S.status === 'wait') h = '<p class="note">Connecting…</p>';
    if (S.status === 'away') h = '<div class="card2"><h3>You are offline</h3><p>Puzzles still work. Your progress is saved on this phone and goes to your account when you are back online.</p></div>';
    if (S.status === 'broken') h = '<div class="card2"><h3>Friends are not ready yet</h3><p>You are logged in, but the database did not answer. If you run this site, check that the setup code was run in Supabase.</p><button class="alt" data-site="retry">Try again</button></div>';
    if (S.status === 'out') h = gate.open ? '' : door();
    if (S.status === 'in') h = `<div class="card2"><h3>Add a friend</h3><p>Your code is</p><div class="mycode"><b>${esc(S.code)}</b><button class="alt" data-site="copy">Copy</button></div><p>Send it to a friend, or type theirs here. One of you is enough.</p><form class="row" id="addF"><input name="code" maxlength="8" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="Friend code" placeholder="Their code" required><button class="go">Add</button></form><p class="oops" role="alert" hidden></p></div><div class="card2 acct"><h3>Your account</h3><p>${esc(S.email)}</p>${S.admin ? '<button class="go adm" data-site="admin">Admin</button>' : ''}<div class="row"><button class="alt" data-site="bye">Log out</button><button class="alt" data-site="del">Delete account</button></div></div>`;
    if (el._h !== h) { el.innerHTML = h; el._h = h; }
  }
  // ---- The admin screen. The database checks who you are every time, so hiding the button is not what keeps it safe.
  const A = document.createElement('dialog'); A.id = 'admD'; A.setAttribute('aria-labelledby', 'admH'); document.body.append(A); let folk = { people: [], total: 0, plus: 0, old: 0 }, what = 'plus', term = '', find = '', askT = 0, askN = 0;
  A.innerHTML = `<style>#admD{border:0;margin:auto;background:var(--bg);color:var(--ink);border-radius:26px;padding:20px 18px 18px;width:min(calc(100% - 24px),480px);max-height:calc(100dvh - 40px - env(safe-area-inset-top,0px));overflow:auto;box-shadow:0 0 0 1.5px var(--rule),0 24px 60px #000a}#admD::backdrop{background:#0b0705d0}#admD .hd{display:flex;align-items:center;justify-content:space-between}#admD h2{font-size:28px}#admD input{width:100%;min-height:50px;border-radius:14px;border:2px solid var(--rule);background:var(--pan);padding:0 14px;margin:12px 0 10px;font-size:17px}#admT[hidden]{display:none}#admM{margin-top:12px}#admM,#admT{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:4px;background:var(--pan);border-radius:15px;padding:4px}#admM button,#admT button{border-radius:12px;font-size:16.5px}#admM [aria-pressed=true],#admT [aria-pressed=true]{background:var(--go);color:var(--goi);font-weight:700}#admL{display:grid;gap:8px;margin-top:14px}#admL>div{display:flex;align-items:center;gap:12px;background:var(--pan);border-radius:16px;padding:10px 12px 10px 15px}#admL span{flex:1;min-width:0;line-height:1.25}#admL b{display:block;font-size:18px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#admL small{display:block;color:var(--soft);font-size:15px;overflow-wrap:anywhere}#admL .on{box-shadow:inset 0 0 0 2px var(--acc)}#admL button{flex:none;border-radius:12px;padding:0 14px;min-height:44px;background:var(--go);color:var(--goi);font-weight:700;font-size:16px}#admL .on button{background:none;color:inherit;box-shadow:inset 0 0 0 1.5px var(--rule)}.door~.adm,.acct .adm{width:100%;margin:10px 0 4px}</style><div class="hd"><h2 id="admH">Admin</h2><button class="alt" data-site="admX">Close</button></div><div id="admM" role="group" aria-label="What to give"></div><p class="note" id="admS" style="margin-top:12px"></p><input id="admF" type="search" placeholder="Name, friend code or whole email" aria-label="Find an account" autocapitalize="none" autocomplete="off" spellcheck="false"><div id="admT" role="group" aria-label="For how long"></div><p class="oops" id="admO" role="alert" hidden></p><div id="admL"></div>`;
  function paintA(bad) {
    $('admO').textContent = bad || ''; $('admO').hidden = !bad; const oldie = what === 'old'; $('admM').innerHTML = [['plus', 'Plus'], ['old', 'Old pieces']].map(([k, t]) => `<button data-site="admM" data-k="${k}" aria-pressed="${what === k}">${t}</button>`).join(''); $('admT').hidden = oldie;
    $('admS').textContent = oldie ? `${folk.old || 0} ${folk.old === 1 ? 'account has' : 'accounts have'} the 10 old piece sets. Nobody else can see them.` : `${folk.total} ${folk.total === 1 ? 'account' : 'accounts'}, ${folk.plus} with Plus. Plus is not on yet, so they get it the day you switch it on.`;
    $('admT').innerHTML = [['', 'Forever'], ['365', 'A year'], ['30', 'A month']].map(([d, t]) => `<button data-site="admT" data-d="${d}" aria-pressed="${term === d}">${t}</button>`).join('');
    $('admL').innerHTML = folk.people.map(p => { const has = oldie ? p.old : p.plus; return `<div class="${has ? 'on' : ''}"><span><b>${esc(p.n || 'No name yet')}${p.me ? ' (you)' : ''}</b><small>${esc(p.mail)} · ${esc(p.code)}</small>${oldie ? has ? '<small>Has the old pieces</small>' : '' : p.plus ? `<small>${p.until ? `Plus until ${new Date(p.until).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}` : 'Plus forever'}</small>` : ''}</span><button data-site="${has ? 'admR' : 'admG'}" data-id="${esc(p.id)}">${has ? 'Remove' : 'Give'}</button></div>`; }).join('') || `<p class="note">${find ? 'Nobody found.' : 'No accounts yet.'}</p>`;
  }
  async function look() { const n = ++askN, d = must(await sb.rpc('admin_people', { p_find: find })); if (n !== askN) return; folk = d; paintA(); }
  // The first time somebody gets the old pieces, this copies the drawings from an old version of the app into the database.
  const FROM = 'https://raw.githubusercontent.com/liqui1/zugzwang/4813f09cc9c4e8ace541f786fa5b0b1360beed28/pieces/', again = x => { throw /admin_old|my_old|schema cache/i.test(String(x?.message)) ? { message: 'First run the new Admin setup file in Supabase, then try again.' } : x; };
  async function giveOld(id, on, say) {
    if (on) { const got = await sb.rpc('admin_old_sets').then(must).catch(again), need = OLDS.filter(k => !got.includes(k)); for (const [i, k] of need.entries()) { say(`${i + 1} of ${need.length}`); const r = await fetch(`${FROM}${k}.json`); if (!r.ok) throw { message: 'Could not get the old pieces. Try again in a bit.' }; must(await sb.rpc('admin_old_put', { p_name: k, p_art: await r.json() })); } }
    await sb.rpc('admin_old', { p_id: id, p_on: on }).then(must).catch(again); if (id === uid) olds(on);
  }
  async function admin() { find = ''; $('admF').value = ''; paintA(); if (!A.open) A.showModal(); document.activeElement?.blur(); try { await look(); } catch (x) { paintA(words(x)); } }
  $('admF').addEventListener('input', e => { find = e.target.value.trim(); clearTimeout(askT); askT = setTimeout(() => look().catch(x => paintA(words(x))), 300); });
  S.draw = draw; const oops = (f, t) => { const p = f.parentNode.querySelector('.oops') || f.querySelector('.oops'); p.textContent = t; p.hidden = !t; };
  document.addEventListener('submit', async e => {
    const f = e.target; if (!f.matches?.('.door') && f.id !== 'addF') return; e.preventDefault(); if (busy) return; busy = true; oops(f, ''); const b = f.querySelector('.go'), t = b.textContent; b.textContent = 'One moment…';
    try {
      if (f.id === 'addF') { must(await sb.rpc('add_friend', { p_code: f.code.value })); f.reset(); await refresh(); S.app.toast('<span><b>Friend added</b><br>They can see you too.</span>'); tap({ beat: Date.now() }); }
      else { if (mode === 'up' && f.nick.value.trim().length < 2) throw { message: 'Pick a nickname with at least 2 letters.' }; if (mode === 'up' && S.app?.rude?.(f.nick.value)) throw { message: 'Pick a nicer nickname.' }; const o = { email: f.email.value.trim(), password: f.pass.value }, r = must(await (mode === 'up' ? sb.auth.signUp(o) : sb.auth.signInWithPassword(o))); if (!r.session) { mode = 'in'; gate.open ? paint() : draw(); const d = document.querySelector('.door'); oops(d, 'Almost there. Open the link in the email from Supabase, then log in here.'); } else { if (mode === 'up') S.app.nick(f.nick.value); starting = null; S.status = 'wait'; if (gate.open) gate.close(); else draw(); await S.app.connect(); if (S.status === 'in') S.app.toast(`<span><b>You are in</b><br>${mode === 'up' ? 'Your progress is saved to your account.' : 'Welcome back.'}</span>`); } }
    } catch (x) { if (f.isConnected) oops(f, words(x)); } finally { busy = false; if (b.isConnected) b.textContent = t; }
  });
  let sure = 0;
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-site]'), a = b?.dataset.site; if (!a) return;
    if (a === 'swap') { const v = b.closest('form').email.value; mode = mode === 'up' ? 'in' : 'up'; gate.open ? paint() : draw(); document.querySelector('.door').email.value = v; }
    if (a === 'skip') gate.close();
    if (a === 'admin') return admin();
    if (a === 'admX') A.close();
    if (a === 'admM') { what = b.dataset.k; paintA(); }
    if (a === 'admT') { term = b.dataset.d; paintA(); }
    if (a === 'admG' || a === 'admR') { const x = folk.people.find(p => p.id === b.dataset.id); if (!x) return; b.disabled = true; b.textContent = '…'; try { if (what === 'old') await giveOld(x.id, a === 'admG', t => { b.textContent = t; }); else must(await sb.rpc('admin_plus', { p_id: x.id, p_days: a === 'admR' ? 0 : term ? +term : null })); await look(); } catch (x) { paintA(words(x)); } }
    if (a === 'retry') { starting = null; S.app.connect(); }
    if (a === 'copy') { const ok = () => { b.textContent = 'Copied'; setTimeout(() => { if (b.isConnected) b.textContent = 'Copy'; }, 1500); }; navigator.clipboard?.writeText(S.code).then(ok, () => {}); }
    if (a === 'unfriend') { try { must(await sb.rpc('remove_friend', { p_id: b.dataset.id })); $('vs').close(); await refresh(); S.app.toast('<span>Removed.</span>'); } catch (x) { S.app.toast(`<span>${esc(words(x))}</span>`); } }
    if (a === 'bye') { b.textContent = 'Saving…'; try { await S.app.save(); } catch {} await dropOld(); await sb.auth.signOut({ scope: 'local' }); location.reload(); }
    if (a === 'del') { if (Date.now() - sure > 5000) { sure = Date.now(); b.textContent = 'Tap again to delete'; setTimeout(() => { if (b.isConnected) b.textContent = 'Delete account'; }, 5000); return; } try { must(await sb.rpc('delete_me')); await dropOld(); await sb.auth.signOut({ scope: 'local' }); location.reload(); } catch (x) { S.app.toast(`<span>${esc(words(x))}</span>`); } }
  });
})();
