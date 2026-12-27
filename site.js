// Website version only: accounts, friends and live play through Supabase.
// It offers the same few calls the app already uses inside Claude (user, db, room), so the game itself does not change.
(() => {
  const URL_ = 'https://nknkxliamxftzgtopubh.supabase.co', KEY = 'sb_publishable_QEN4BPKUEUkyWELnAGeqLw_DQD8evkN'; // both are made to be public
  if (!window.supabase) return;
  const sb = window.supabase.createClient(URL_, KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }), $ = i => document.getElementById(i);
  const S = window.ZUG_NET = { status: 'wait', email: '', code: '', app: null }; let uid = null, friends = [], cards = {}, subs = [], starting = null;
  const esc = t => String(t ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`), hasToken = () => { try { return Object.keys(localStorage).some(k => /^sb-.*-auth-token$/.test(k)); } catch { return false; } };
  const words = e => { const m = String(e?.message || e || ''); return /invalid login/i.test(m) ? 'That email and password do not match. Forgot it? Ask whoever runs this site to reset it.' : /already registered|already exists/i.test(m) ? 'There is already an account with that email. Try logging in.' : /not confirmed/i.test(m) ? 'This email is not confirmed yet. Open the link in the email from Supabase, then log in.' : /password/i.test(m) && /least|weak|short/i.test(m) ? 'Pick a password with at least 8 characters.' : /rate|too many|seconds/i.test(m) ? 'Too many tries. Wait a minute and try again.' : /fetch|network|load failed/i.test(m) ? 'No connection. Check your internet and try again.' : m || 'Something went wrong. Try again.'; };
  const must = r => { if (r.error) throw r.error; return r.data; };

  // ---- Starting up: are we logged in?
  S.start = () => starting ||= (async () => {
    let s = null; try { s = (await sb.auth.getSession()).data.session; } catch {}
    if (!s) { S.status = hasToken() && !navigator.onLine ? 'away' : 'out'; draw(); greet(); return null; }
    uid = s.user.id; S.email = s.user.email || ''; try { S.code = must(await sb.rpc('my_code')); S.status = 'in'; } catch (e) { S.status = navigator.onLine && !/fetch|network|load failed/i.test(String(e?.message)) ? 'broken' : 'away'; } draw(); return S.status === 'in' ? uid : null;
  })();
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

  // ---- Live: you speak on your own channel and listen on your friends' channels
  const tabId = Math.random().toString(36).slice(2, 12), chans = {}, peerFs = [], connFs = []; let state = {}, live = false, sending = false, more = false, last = [];
  const channel = id => sb.channel(`live:${id}`, { config: { private: true, presence: { key: id === uid ? tabId : `ear-${tabId}` } } });
  function listen() {
    if (!room.open) return; const want = new Set([uid, ...friends]);
    for (const id of Object.keys(chans)) if (!want.has(id)) { sb.removeChannel(chans[id]); delete chans[id]; gather(); }
    for (const id of want) if (!chans[id]) { const c = chans[id] = channel(id).on('presence', { event: 'sync' }, () => gather()); c.subscribe(st => { if (id !== uid) return; const on = st === 'SUBSCRIBED'; if (on !== live) { live = on; connFs.forEach(f => f(on)); } if (on) send(); }); }
  }
  function gather() { const out = []; for (const id of Object.keys(chans)) for (const [key, metas] of Object.entries(chans[id].presenceState())) { const m = metas.at(-1); if (!m?.s || key.startsWith('ear-')) continue; const p = { ...m.s }; if (p.who2) p.who2 = { ...p.who2, id }; out.push({ peer: key, by: id, isMe: id === uid, sameTab: key === tabId, kind: 'viewer', guest: false, presence: p }); } if (!out.some(p => p.sameTab)) out.push({ peer: tabId, by: uid, isMe: true, sameTab: true, kind: 'viewer', guest: false, presence: state }); const beats = out.map(p => p.by + (p.presence.beat || '')).join(); if (last.beats && last.beats !== beats) soon(); last = out; last.beats = beats; peerFs.forEach(f => f({ peers: out })); }
  async function send() { if (sending) { more = true; return; } sending = true; do { more = false; try { if (live) await chans[uid].track({ s: state }); } catch {} } while (more); sending = false; }
  const tap = p => { state = { ...state }; for (const k in p) p[k] === null ? delete state[k] : state[k] = p[k]; return send(); };
  const room = { open: false, presence: async p => tap(p), onPeers: f => { peerFs.push(f); room.open = true; listen(); }, onConnection: f => { connFs.push(f); if (live) f(true); } };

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
    if (S.status === 'in') h = `<div class="card2"><h3>Add a friend</h3><p>Your code is</p><div class="mycode"><b>${esc(S.code)}</b><button class="alt" data-site="copy">Copy</button></div><p>Send it to a friend, or type theirs here. One of you is enough.</p><form class="row" id="addF"><input name="code" maxlength="8" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="Friend code" placeholder="Their code" required><button class="go">Add</button></form><p class="oops" role="alert" hidden></p></div><div class="card2 acct"><h3>Your account</h3><p>${esc(S.email)}</p><div class="row"><button class="alt" data-site="bye">Log out</button><button class="alt" data-site="del">Delete account</button></div></div>`;
    if (el._h !== h) { el.innerHTML = h; el._h = h; }
  }
  S.draw = draw; const oops = (f, t) => { const p = f.parentNode.querySelector('.oops') || f.querySelector('.oops'); p.textContent = t; p.hidden = !t; };
  document.addEventListener('submit', async e => {
    const f = e.target; if (!f.matches?.('.door') && f.id !== 'addF') return; e.preventDefault(); if (busy) return; busy = true; oops(f, ''); const b = f.querySelector('.go'), t = b.textContent; b.textContent = 'One moment…';
    try {
      if (f.id === 'addF') { must(await sb.rpc('add_friend', { p_code: f.code.value })); f.reset(); await refresh(); S.app.toast('<span><b>Friend added</b><br>They can see you too.</span>'); tap({ beat: Date.now() }); }
      else { if (mode === 'up' && f.nick.value.trim().length < 2) throw { message: 'Pick a nickname with at least 2 letters.' }; const o = { email: f.email.value.trim(), password: f.pass.value }, r = must(await (mode === 'up' ? sb.auth.signUp(o) : sb.auth.signInWithPassword(o))); if (!r.session) { mode = 'in'; gate.open ? paint() : draw(); const d = document.querySelector('.door'); oops(d, 'Almost there. Open the link in the email from Supabase, then log in here.'); } else { if (mode === 'up') S.app.nick(f.nick.value); starting = null; S.status = 'wait'; if (gate.open) gate.close(); else draw(); await S.app.connect(); if (S.status === 'in') S.app.toast(`<span><b>You are in</b><br>${mode === 'up' ? 'Your progress is saved to your account.' : 'Welcome back.'}</span>`); } }
    } catch (x) { if (f.isConnected) oops(f, words(x)); } finally { busy = false; if (b.isConnected) b.textContent = t; }
  });
  let sure = 0;
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-site]'), a = b?.dataset.site; if (!a) return;
    if (a === 'swap') { const v = b.closest('form').email.value; mode = mode === 'up' ? 'in' : 'up'; gate.open ? paint() : draw(); document.querySelector('.door').email.value = v; }
    if (a === 'skip') gate.close();
    if (a === 'retry') { starting = null; S.app.connect(); }
    if (a === 'copy') { const ok = () => { b.textContent = 'Copied'; setTimeout(() => { if (b.isConnected) b.textContent = 'Copy'; }, 1500); }; navigator.clipboard?.writeText(S.code).then(ok, () => {}); }
    if (a === 'unfriend') { try { must(await sb.rpc('remove_friend', { p_id: b.dataset.id })); $('vs').close(); await refresh(); S.app.toast('<span>Removed.</span>'); } catch (x) { S.app.toast(`<span>${esc(words(x))}</span>`); } }
    if (a === 'bye') { b.textContent = 'Saving…'; try { await S.app.save(); } catch {} await sb.auth.signOut({ scope: 'local' }); location.reload(); }
    if (a === 'del') { if (Date.now() - sure > 5000) { sure = Date.now(); b.textContent = 'Tap again to delete'; setTimeout(() => { if (b.isConnected) b.textContent = 'Delete account'; }, 5000); return; } try { must(await sb.rpc('delete_me')); await sb.auth.signOut({ scope: 'local' }); location.reload(); } catch (x) { S.app.toast(`<span>${esc(words(x))}</span>`); } }
  });
})();
