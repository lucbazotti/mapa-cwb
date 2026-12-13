/* ViceMaps - contas, sessões, sincronização dos dados do usuário e colecionáveis */
const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const hex = (b) => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const rnd = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));
const ITER = 50000;
const SESSION_DAYS = 180;
const RADIUS = 15, MAX_ACC = 30;
const DATA_KEYS = /^cwb\.[a-zA-Z0-9]{1,24}$/;

async function pbkdf2(pass, salt, iter) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: iter }, k, 256));
}
async function makePw(pass) { const s = rnd(16); return 'p2$' + ITER + '$' + s + '$' + await pbkdf2(pass, s, ITER); }
async function checkPw(pass, stored) {
  if (!stored) return false;
  const [v, it, s, h] = stored.split('$'); if (v !== 'p2') return false;
  const got = await pbkdf2(pass, s, +it);
  if (got.length !== h.length) return false;
  let d = 0; for (let i = 0; i < h.length; i++) d |= got.charCodeAt(i) ^ h.charCodeAt(i);
  return d === 0;
}
const normEmail = (e) => String(e || '').trim().toLowerCase().slice(0, 120);
const okEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
const cleanName = (s) => String(s || '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, 40);

async function newSession(env, uid, now) {
  const t = rnd(32);
  await env.DB.prepare('INSERT INTO sessions (token, uid, created, seen) VALUES (?, ?, ?, ?)').bind(t, uid, now, now).run();
  return t;
}
export async function sessionUser(req, env, now) {
  const t = req.headers.get('x-session'); if (!t || t.length !== 64) return null;
  const s = await env.DB.prepare('SELECT s.uid, s.seen, u.email, u.name FROM sessions s JOIN users u ON u.id = s.uid WHERE s.token = ?').bind(t).first();
  if (!s) return null;
  if (now - s.seen > SESSION_DAYS * 864e5) { await env.DB.prepare('DELETE FROM sessions WHERE token = ?').bind(t).run(); return null; }
  if (now - s.seen > 36e5) await env.DB.prepare('UPDATE sessions SET seen = ? WHERE token = ?').bind(now, t).run();
  return { id: s.uid, email: s.email, name: s.name, token: t };
}
function dist(a, b) {
  const R = 6371000, r = Math.PI / 180, dl = (b[1] - a[1]) * r, dn = (b[0] - a[0]) * r;
  const x = Math.sin(dl / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dn / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
function pub(row, f) { const i = JSON.parse(row.info); return Object.assign({ id: row.id }, i, f ? { ts: f.ts, how: f.how } : {}); }

export async function account(p, req, env, body, now) {
  if (p === '/config') return J({ google: env.GOOGLE_CLIENT_ID || null });

  if (p === '/auth/register' && req.method === 'POST') {
    const email = normEmail(body.email), name = cleanName(body.name), pass = String(body.password || '');
    if (!okEmail(email)) return J({ error: 'Digite um e-mail válido.' }, 400);
    if (!name) return J({ error: 'Digite seu nome.' }, 400);
    if (pass.length < 8) return J({ error: 'A senha precisa ter pelo menos 8 caracteres.' }, 400);
    const ex = await env.DB.prepare('SELECT id, pw FROM users WHERE email = ?').bind(email).first();
    if (ex) return J({ error: ex.pw ? 'Já existe uma conta com este e-mail. Use Entrar.' : 'Este e-mail já entra com o Google. Use o botão do Google.' }, 409);
    const id = rnd(10);
    await env.DB.prepare('INSERT INTO users (id, email, name, pw, created) VALUES (?, ?, ?, ?, ?)').bind(id, email, name, await makePw(pass), now).run();
    return J({ token: await newSession(env, id, now), user: { id, email, name }, isNew: true });
  }

  if (p === '/auth/login' && req.method === 'POST') {
    const email = normEmail(body.email), pass = String(body.password || '');
    const u = await env.DB.prepare('SELECT id, name, pw, fails, lock_until FROM users WHERE email = ?').bind(email).first();
    if (u && u.lock_until > now) return J({ error: 'Muitas tentativas. Tente de novo em alguns minutos.' }, 429);
    if (!u || !u.pw || !(await checkPw(pass, u.pw))) {
      if (u) { const f = (u.fails || 0) + 1; await env.DB.prepare('UPDATE users SET fails = ?, lock_until = ? WHERE id = ?').bind(f >= 5 ? 0 : f, f >= 5 ? now + 10 * 6e4 : 0, u.id).run(); }
      return J({ error: u && !u.pw ? 'Esta conta entra com o Google. Use o botão do Google.' : 'E-mail ou senha incorretos.' }, 401);
    }
    if (u.fails) await env.DB.prepare('UPDATE users SET fails = 0, lock_until = 0 WHERE id = ?').bind(u.id).run();
    return J({ token: await newSession(env, u.id, now), user: { id: u.id, email, name: u.name } });
  }

  if (p === '/auth/google' && req.method === 'POST') {
    if (!env.GOOGLE_CLIENT_ID) return J({ error: 'O login com Google ainda não foi configurado.' }, 400);
    const r = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(String(body.credential || '')));
    const t = r.ok ? await r.json() : null;
    if (!t || t.aud !== env.GOOGLE_CLIENT_ID || !/accounts\.google\.com$/.test(t.iss || '') || String(t.email_verified) !== 'true' || +t.exp * 1000 < now) return J({ error: 'Não foi possível confirmar sua conta Google.' }, 401);
    const email = normEmail(t.email);
    let u = await env.DB.prepare('SELECT id, name FROM users WHERE google = ?').bind(t.sub).first();
    let isNew = false;
    if (!u) {
      u = await env.DB.prepare('SELECT id, name FROM users WHERE email = ?').bind(email).first();
      if (u) await env.DB.prepare('UPDATE users SET google = ? WHERE id = ?').bind(t.sub, u.id).run();
      else { u = { id: rnd(10), name: cleanName(t.name || t.given_name || email.split('@')[0]) }; isNew = true; await env.DB.prepare('INSERT INTO users (id, email, name, google, created) VALUES (?, ?, ?, ?, ?)').bind(u.id, email, u.name, t.sub, now).run(); }
    }
    return J({ token: await newSession(env, u.id, now), user: { id: u.id, email, name: u.name }, isNew });
  }

  if (!p.startsWith('/me') && !p.startsWith('/data') && !p.startsWith('/col') && p !== '/auth/logout') return null;
  const me = await sessionUser(req, env, now);
  if (!me) return J({ error: 'Entre na sua conta.', auth: false }, 401);

  if (p === '/auth/logout') { await env.DB.prepare('DELETE FROM sessions WHERE token = ?').bind(me.token).run(); return J({ ok: true }); }

  if (p === '/me') {
    const rows = await env.DB.prepare('SELECT k, v FROM udata WHERE uid = ?').bind(me.id).all();
    const data = {}; (rows.results || []).forEach(r => { data[r.k] = r.v; });
    return J({ user: { id: me.id, email: me.email, name: me.name }, data });
  }
  if (p === '/me/name' && req.method === 'POST') {
    const name = cleanName(body.name); if (!name) return J({ error: 'Digite um nome.' }, 400);
    await env.DB.prepare('UPDATE users SET name = ? WHERE id = ?').bind(name, me.id).run();
    return J({ ok: true, name });
  }

  if (p === '/data' && req.method === 'POST') {
    const set = body.set || {}, keys = Object.keys(set).filter(k => DATA_KEYS.test(k)).slice(0, 40);
    const st = [];
    for (const k of keys) {
      const v = set[k] == null ? null : String(set[k]);
      if (v && v.length > 1800000) return J({ error: 'Dados grandes demais para ' + k }, 413);
      st.push(v == null ? env.DB.prepare('DELETE FROM udata WHERE uid = ? AND k = ?').bind(me.id, k)
        : env.DB.prepare('INSERT OR REPLACE INTO udata (uid, k, v, updated) VALUES (?, ?, ?, ?)').bind(me.id, k, v, now));
    }
    if (st.length) await env.DB.batch(st);
    return J({ ok: true, saved: st.length });
  }

  if (p === '/col') {
    const total = await env.DB.prepare('SELECT COUNT(*) AS n FROM colls WHERE active = 1').first();
    const rows = await env.DB.prepare('SELECT c.id, c.info, f.ts, f.how FROM found f JOIN colls c ON c.id = f.cid WHERE f.uid = ? ORDER BY f.ts DESC').bind(me.id).all();
    return J({ total: total ? total.n : 0, items: (rows.results || []).map(r => pub(r, r)) });
  }

  if (p === '/col/check' && req.method === 'POST') {
    const lat = +body.lat, lon = +body.lon, acc = +body.acc || 999;
    if (!isFinite(lat) || !isFinite(lon)) return J({ error: 'Posição inválida' }, 400);
    if (acc > MAX_ACC) return J({ found: [], next: 10 });
    const rows = await env.DB.prepare('SELECT id, lon, lat, info FROM colls WHERE active = 1 AND id NOT IN (SELECT cid FROM found WHERE uid = ?)').bind(me.id).all();
    const got = [], st = []; let near = Infinity;
    for (const r of (rows.results || [])) {
      const d = dist([lon, lat], [r.lon, r.lat]);
      if (d <= RADIUS) { got.push(pub(r, { ts: now, how: 'gps' })); st.push(env.DB.prepare('INSERT OR IGNORE INTO found (uid, cid, ts, how) VALUES (?, ?, ?, ?)').bind(me.id, r.id, now, 'gps')); }
      else near = Math.min(near, d);
    }
    if (st.length) await env.DB.batch(st);
    const cnt = await env.DB.prepare('SELECT (SELECT COUNT(*) FROM found WHERE uid = ?) AS got, (SELECT COUNT(*) FROM colls WHERE active = 1) AS total').bind(me.id).first();
    return J({ found: got, next: near === Infinity ? 5000 : Math.max(5, Math.min(5000, Math.floor((near - RADIUS) * 0.8))), got: cnt.got, total: cnt.total });
  }

  if (p === '/col/qr' && req.method === 'POST') {
    const code = String(body.code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16);
    const r = code && await env.DB.prepare('SELECT id, info FROM colls WHERE active = 1 AND code = ?').bind(code).first();
    if (!r) return J({ error: 'Código não reconhecido.' }, 404);
    const ex = await env.DB.prepare('SELECT ts FROM found WHERE uid = ? AND cid = ?').bind(me.id, r.id).first();
    if (!ex) await env.DB.prepare('INSERT INTO found (uid, cid, ts, how) VALUES (?, ?, ?, ?)').bind(me.id, r.id, now, 'qr').run();
    return J({ found: ex ? [] : [pub(r, { ts: now, how: 'qr' })], already: !!ex });
  }
  return J({ error: 'Rota desconhecida' }, 404);
}
