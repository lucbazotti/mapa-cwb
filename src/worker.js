/* ViceMaps - servidor: grupo, localização, tarefas compartilhadas e zonas de risco a partir de notícias */
import region from '../public/region.json';
import { account } from './account.js';

const RING = region.geometry.coordinates[0];
const COLORS = ['#ff5fa2', '#2bbfae', '#f2c230', '#5aa9ff', '#a77bff', '#ff8a3d', '#7fdc8c', '#ff5f5f'];

const CITIES = [
  ['Curitiba', 'PR'], ['São José dos Pinhais', 'PR'], ['Campo Largo', 'PR'], ['Criciúma', 'SC'],
  ['Joinville', 'SC'], ['Itajaí', 'SC'], ['Balneário Camboriú', 'SC'], ['Palhoça', 'SC'], ['São José', 'SC'],
  ['Biguaçu', 'SC'], ['Tubarão', 'SC'], ['Itapema', 'SC'], ['Navegantes', 'SC'], ['Tijucas', 'SC'],
  ['Laguna', 'SC'], ['Imbituba', 'SC'], ['Içara', 'SC'], ['Barra Velha', 'SC'], ['Araquari', 'SC'],
  ['Garuva', 'SC'], ['Tijucas do Sul', 'PR'], ['Porto Belo', 'SC'], ['Capivari de Baixo', 'SC'], ['Paulo Lopes', 'SC']
];
const CRIME = /(assalt|roub|furt|tirotei|baleado|tiros?\b|homic[ií]d|latroc[ií]n|assassin|esfaque|facad|persegui[cç]|tr[aá]fico|traficante|arrast[aã]o|sequestr|suspeit|arma de fogo|executad|morto a|invas[aã]o|golpe de faca)/i;
const NOT_LOCAL = /(ranking|estat[ií]stic|balan[cç]o|levantamento|queda de|[ií]ndice|pesquisa|julgamento|condenad|anos de pris[aã]o|j[uú]ri|senado|c[aâ]mara|stf|stj)/i;
const CWB_BAIRROS = ['Abranches', 'Água Verde', 'Ahú', 'Alto Boqueirão', 'Alto da Glória', 'Alto da Rua XV', 'Atuba', 'Augusta', 'Bacacheri', 'Bairro Alto', 'Barreirinha', 'Batel', 'Bigorrilho', 'Boa Vista', 'Bom Retiro', 'Boqueirão', 'Butiatuvinha', 'Cabral', 'Cachoeira', 'Cajuru', 'Campina do Siqueira', 'Campo Comprido', 'Campo de Santana', 'Capão da Imbuia', 'Capão Raso', 'Cascatinha', 'Caximba', 'Centro Cívico', 'Cidade Industrial', 'CIC', 'Cristo Rei', 'Fanny', 'Fazendinha', 'Ganchinho', 'Guabirotuba', 'Guaíra', 'Hauer', 'Hugo Lange', 'Jardim Botânico', 'Jardim das Américas', 'Jardim Social', 'Juvevê', 'Lamenha Pequena', 'Lindóia', 'Mercês', 'Mossunguê', 'Novo Mundo', 'Orleans', 'Parolin', 'Pilarzinho', 'Pinheirinho', 'Portão', 'Prado Velho', 'Rebouças', 'Riviera', 'Santa Cândida', 'Santa Felicidade', 'Santa Quitéria', 'Santo Inácio', 'São Braz', 'São Francisco', 'São João', 'São Lourenço', 'São Miguel', 'Seminário', 'Sítio Cercado', 'Taboão', 'Tarumã', 'Tatuquara', 'Tingui', 'Uberaba', 'Umbará', 'Vila Izabel', 'Vista Alegre', 'Xaxim', 'Vila Torres', 'Vila Parolin'];

const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'cache-control': 'no-store' } });
const rid = (n = 16) => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, '0')).join('');
const code6 = () => { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; return [...crypto.getRandomValues(new Uint8Array(6))].map(b => A[b % A.length]).join(''); };
const clean = (s, n) => String(s || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
async function hash(s) { const d = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(s)); return [...new Uint8Array(d)].slice(0, 10).map(b => b.toString(16).padStart(2, '0')).join(''); }
function inRegion(lon, lat) {
  let ins = false;
  for (let i = 0, j = RING.length - 1; i < RING.length; j = i++) {
    const [xi, yi] = RING[i], [xj, yj] = RING[j];
    if (((yi > lat) !== (yj > lat)) && (lon < (xj - xi) * (lat - yi) / (yj - yi) + xi)) ins = !ins;
  }
  return ins;
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/api/')) {
      if (req.method === 'OPTIONS') return json({});
      try { return await api(req, env, url); } catch (e) { return json({ error: 'Erro no servidor', detail: String(e && e.message || e) }, 500); }
    }
    return env.ASSETS ? env.ASSETS.fetch(req) : new Response('Não encontrado', { status: 404 });
  },
  async scheduled(ev, env, ctx) { ctx.waitUntil(scanNews(env)); }
};

async function member(req, env) {
  const t = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!t) return null;
  return await env.DB.prepare('SELECT m.*, g.name AS gname, g.code AS gcode FROM members m JOIN groups g ON g.id = m.group_id WHERE m.token = ?').bind(t).first();
}
async function groupInfo(env, me) {
  const { results } = await env.DB.prepare('SELECT m.id, m.name, m.color, m.photo, l.lon, l.lat, l.acc, l.hd, l.ts FROM members m LEFT JOIN locations l ON l.member_id = m.id WHERE m.group_id = ? ORDER BY m.created').bind(me.group_id).all();
  return { id: me.group_id, name: me.gname, code: me.gcode, me: me.id, members: results.map(r => ({ id: r.id, name: r.name, color: r.color, photo: r.photo || null, loc: r.ts ? { lon: r.lon, lat: r.lat, acc: r.acc, hd: r.hd, ts: r.ts } : null })) };
}

async function api(req, env, url) {
  const p = url.pathname.replace(/^\/api/, ''), now = Date.now();
  const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};
  const acc = await account(p, req, env, body, now);
  if (acc) return acc;

  if (p === '/zones') return json({ now, zones: await activeZones(env, now) });
  if (p === '/overture') {
    const c = await env.DB.prepare("SELECT v FROM meta WHERE k = 'ovrel'").first();
    let o = c ? JSON.parse(c.v) : null;
    if (!o || now - o.ts > 86400e3) {
      try {
        const j = await (await fetch('https://stac.overturemaps.org/', { headers: { 'user-agent': 'ViceMaps' } })).json();
        if (j && typeof j.latest === 'string') { o = { rel: j.latest, ts: now }; await env.DB.prepare("INSERT OR REPLACE INTO meta (k, v) VALUES ('ovrel', ?)").bind(JSON.stringify(o)).run(); }
      } catch (e) {}
    }
    return json({ release: o ? o.rel : null });
  }
  if (p === '/diag' && req.method === 'POST') {
    await env.DB.prepare("INSERT OR REPLACE INTO meta (k, v) VALUES ('diag', ?)").bind(JSON.stringify({ ts: now, ...body }).slice(0, 4000)).run();
    return json({ ok: true });
  }
  if (p === '/_scan' && env.DEV === '1') return json({ log: await scanNews(env, body) });
  if (p === '/status') return json({ now, last: JSON.parse(((await env.DB.prepare("SELECT v FROM meta WHERE k = 'lastlog'").first()) || { v: 'null' }).v), zones: (await env.DB.prepare('SELECT COUNT(*) AS n FROM zones WHERE expires > ?').bind(now).first()).n });

  if (p === '/group' && req.method === 'POST') {
    const name = clean(body.name, 40), gname = clean(body.groupName, 40) || 'Meu grupo';
    if (!name) return json({ error: 'Informe seu nome.' }, 400);
    const gid = rid(8), mid = rid(8), token = rid(24); let code = code6();
    for (let i = 0; i < 4 && await env.DB.prepare('SELECT 1 FROM groups WHERE code = ?').bind(code).first(); i++) code = code6();
    await env.DB.batch([
      env.DB.prepare('INSERT INTO groups (id, code, name, created) VALUES (?, ?, ?, ?)').bind(gid, code, gname, now),
      env.DB.prepare('INSERT INTO members (id, group_id, name, color, token, created) VALUES (?, ?, ?, ?, ?, ?)').bind(mid, gid, name, COLORS[0], token, now)
    ]);
    const me = await member(new Request(url, { headers: { authorization: 'Bearer ' + token } }), env);
    return json({ token, group: await groupInfo(env, me) });
  }
  if (p === '/join' && req.method === 'POST') {
    const name = clean(body.name, 40), code = clean(body.code, 10).toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!name || !code) return json({ error: 'Informe o código e seu nome.' }, 400);
    const g = await env.DB.prepare('SELECT * FROM groups WHERE code = ?').bind(code).first();
    if (!g) return json({ error: 'Código não encontrado.' }, 404);
    const n = (await env.DB.prepare('SELECT COUNT(*) AS n FROM members WHERE group_id = ?').bind(g.id).first()).n;
    if (n >= 12) return json({ error: 'Este grupo já está cheio.' }, 400);
    const mid = rid(8), token = rid(24);
    await env.DB.prepare('INSERT INTO members (id, group_id, name, color, token, created) VALUES (?, ?, ?, ?, ?, ?)').bind(mid, g.id, name, COLORS[n % COLORS.length], token, now).run();
    const me = await member(new Request(url, { headers: { authorization: 'Bearer ' + token } }), env);
    return json({ token, group: await groupInfo(env, me) });
  }

  const me = await member(req, env);
  if (!me) return json({ error: 'Acesso não autorizado.' }, 401);

  if (p === '/sync') {
    const since = +url.searchParams.get('since') || 0;
    const { results } = await env.DB.prepare('SELECT id, author, data, updated, deleted FROM tasks WHERE group_id = ? AND updated > ? ORDER BY updated').bind(me.group_id, since).all();
    return json({ now, group: await groupInfo(env, me), tasks: results.map(r => ({ id: r.id, author: r.author, updated: r.updated, deleted: !!r.deleted, data: r.deleted ? null : JSON.parse(r.data) })) });
  }
  if (p === '/loc' && req.method === 'POST') {
    if (body.off) await env.DB.prepare('DELETE FROM locations WHERE member_id = ?').bind(me.id).run();
    else {
      const lon = +body.lon, lat = +body.lat;
      if (!isFinite(lon) || !isFinite(lat)) return json({ error: 'Posição inválida.' }, 400);
      await env.DB.prepare('INSERT INTO locations (member_id, lon, lat, acc, hd, ts) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(member_id) DO UPDATE SET lon = excluded.lon, lat = excluded.lat, acc = excluded.acc, hd = excluded.hd, ts = excluded.ts')
        .bind(me.id, lon, lat, +body.acc || null, isFinite(+body.hd) ? +body.hd : null, now).run();
    }
    return json({ ok: true, now });
  }
  if (p === '/task' && req.method === 'POST') {
    const t = body.task || {}, id = clean(t.id, 40);
    if (!id) return json({ error: 'Tarefa inválida.' }, 400);
    const ex = await env.DB.prepare('SELECT group_id FROM tasks WHERE id = ?').bind(id).first();
    if (ex && ex.group_id !== me.group_id) return json({ error: 'Tarefa de outro grupo.' }, 403);
    const data = JSON.stringify(t); if (data.length > 8000) return json({ error: 'Tarefa grande demais.' }, 400);
    await env.DB.prepare('INSERT INTO tasks (id, group_id, author, data, updated, deleted) VALUES (?, ?, ?, ?, ?, 0) ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated = excluded.updated, deleted = 0')
      .bind(id, me.group_id, t.author || me.id, data, now).run();
    return json({ ok: true, updated: now });
  }
  if (p === '/task/delete' && req.method === 'POST') {
    await env.DB.prepare('UPDATE tasks SET deleted = 1, data = \'{}\', updated = ? WHERE id = ? AND group_id = ?').bind(now, clean(body.id, 40), me.group_id).run();
    return json({ ok: true, updated: now });
  }
  if (p === '/photo' && req.method === 'POST') {
    const ph = String(body.photo || '');
    if (ph && (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(ph) || ph.length > 80000)) return json({ error: 'Foto inválida ou grande demais.' }, 400);
    await env.DB.prepare('UPDATE members SET photo = ? WHERE id = ?').bind(ph || null, me.id).run();
    return json({ ok: true });
  }
  if (p === '/rename' && req.method === 'POST') {
    const name = clean(body.name, 40); if (name) await env.DB.prepare('UPDATE members SET name = ? WHERE id = ?').bind(name, me.id).run();
    return json({ ok: true, group: await groupInfo(env, me) });
  }
  if (p === '/leave' && req.method === 'POST') {
    await env.DB.batch([env.DB.prepare('DELETE FROM locations WHERE member_id = ?').bind(me.id), env.DB.prepare('DELETE FROM members WHERE id = ?').bind(me.id)]);
    return json({ ok: true });
  }
  return json({ error: 'Rota desconhecida.' }, 404);
}

async function activeZones(env, now) {
  const { results } = await env.DB.prepare('SELECT id, lon, lat, r, kind, title, source, url, place, city, ts, expires FROM zones WHERE expires > ? ORDER BY ts DESC LIMIT 300').bind(now).all();
  return results;
}

/* ---------- leitura de notícias (a cada 5 minutos) ---------- */
function decode(s) {
  return s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
}
function tag(x, t) { const a = x.indexOf('<' + t), b = x.indexOf('</' + t + '>', a); if (a < 0 || b < 0) return ''; return x.slice(x.indexOf('>', a) + 1, b); }
export function parseRss(xml) {
  const out = []; let i = 0;
  while ((i = xml.indexOf('<item>', i)) > -1 && out.length < 60) {
    const j = xml.indexOf('</item>', i); if (j < 0) break;
    const it = xml.slice(i, j); i = j;
    const title = decode(tag(it, 'title')), src = decode(tag(it, 'source'));
    out.push({ title: src && title.endsWith(' - ' + src) ? title.slice(0, -(src.length + 3)) : title, link: decode(tag(it, 'link')), date: Date.parse(decode(tag(it, 'pubDate'))) || Date.now(), desc: decode(tag(it, 'description')), source: src });
  }
  return out;
}
function kindOf(t) {
  if (/homic|latroc|assassin|executad|morto|tirotei|baleado|tiros|troca de tiros/i.test(t)) return 'violência';
  if (/tr[aá]fico|traficante/i.test(t)) return 'tráfico';
  if (/persegui/i.test(t)) return 'perseguição policial';
  if (/assalt|roub|arrast|sequestr/i.test(t)) return 'roubo';
  if (/furt/i.test(t)) return 'furto';
  if (/esfaque|facad/i.test(t)) return 'violência';
  return 'suspeita';
}
const W = "[A-ZÁÉÍÓÚÂÊÔÃÕÇ][\\wÀ-ú'.-]*";
const NAME = `${W}(?:\\s+(?:d[aeo]s?|de|e)\\s+${W}|\\s+${W}){0,4}`;
export function places(text, city) {
  const found = [];
  const push = (q, r, label) => { if (q && !found.some(f => f.q === q)) found.push({ q, r, label }); };
  let m;
  const street = new RegExp(`\\b((?:Rua|Avenida|Av\\.|Alameda|Travessa|Rodovia|Praça|Estrada|Linha Verde)\\s+${NAME})`, 'g');
  while ((m = street.exec(text))) push(m[1].replace(/^Av\./, 'Avenida'), 350, m[1]);
  const bairro = new RegExp(`\\b(?:bairro|vila|jardim|conjunto|residencial|comunidade)\\s+(${NAME})`, 'gi');
  while ((m = bairro.exec(text))) { const full = /^(vila|jardim|conjunto|residencial)/i.test(m[0]) ? m[0].replace(/^(\w)/, c => c.toUpperCase()) : m[1]; push(full, 700, full); }
  if (city === 'Curitiba') for (const b of CWB_BAIRROS) if (new RegExp(`(^|[^\\wÀ-ú])${b}([^\\wÀ-ú]|$)`).test(text)) push(b === 'CIC' ? 'Cidade Industrial' : b, 800, b);
  if (/\b(no|do) Centro\b/.test(text)) push('Centro', 600, 'Centro');
  return found.slice(0, 2);
}
async function geocode(env, q, city, uf, budget) {
  const key = (q + '|' + city + '|' + uf).toLowerCase();
  const c = await env.DB.prepare('SELECT lon, lat FROM geocache WHERE q = ?').bind(key).first();
  if (c) return c.lon == null ? null : c;
  if (budget.n <= 0) return undefined;
  budget.n--; if (budget.wait) await new Promise(r => setTimeout(r, 1100)); budget.wait = true;
  const u = 'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=br&q=' + encodeURIComponent(`${q}, ${city}, ${uf}`);
  let res = null;
  try {
    const r = await fetch(u, { headers: { 'user-agent': 'ViceMaps/1.0 (app pessoal de mapa)', 'accept-language': 'pt-BR' } });
    const j = await r.json(); if (j && j[0]) res = { lon: +j[0].lon, lat: +j[0].lat };
  } catch (e) { return undefined; }
  await env.DB.prepare('INSERT OR REPLACE INTO geocache (q, lon, lat, ts) VALUES (?, ?, ?, ?)').bind(key, res ? res.lon : null, res ? res.lat : null, Date.now()).run();
  return res;
}
const Q = '(assalto OR roubo OR furto OR tiroteio OR baleado OR homicídio OR "perseguição policial" OR tráfico OR suspeito OR esfaqueado OR arrastão)';
const FEEDS = ['https://www.bandab.com.br/seguranca/feed/', 'https://www.tribunapr.com.br/noticias/seguranca/feed/', 'https://www.bandab.com.br/feed/', 'https://www.tribunapr.com.br/feed/', 'https://www.bemparana.com.br/feed/', 'https://g1.globo.com/rss/g1/pr/parana/', 'https://g1.globo.com/rss/g1/sc/santa-catarina/', 'https://ndmais.com.br/feed/'];
const UA = { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36', 'accept': 'application/rss+xml, application/xml, text/xml, */*', 'accept-language': 'pt-BR,pt;q=0.9' };
async function getXml(url, simple) {
  const r = await fetch(url, { headers: simple ? { 'user-agent': 'Mozilla/5.0 ViceMaps' } : UA, redirect: 'follow' });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const t = await r.text();
  if (t.indexOf('<item') < 0) throw new Error('sem itens (' + t.length + ' bytes)');
  return t.length > 400000 ? t.slice(0, 400000) : t;
}
async function feed(kind, city, uf) {
  if (kind === 'gnews') return parseRss(await getXml('https://news.google.com/rss/search?hl=pt-BR&gl=BR&ceid=BR:pt-419&q=' + encodeURIComponent(`${Q} "${city}" ${uf === 'SC' ? 'SC' : ''} when:2d`), true));
  if (kind === 'bing') return parseRss(await getXml('https://www.bing.com/news/search?format=rss&setlang=pt-br&cc=BR&q=' + encodeURIComponent(`"${city}" ${Q}`)));
  return parseRss(await getXml(city));
}
const BY_LEN = CITIES.slice().sort((a, b) => b[0].length - a[0].length);
function cityOf(text) {
  for (const [c, uf] of BY_LEN) if (new RegExp(`(^|[^\\wÀ-ú])${c}([^\\wÀ-ú]|$)`).test(text)) return [c, uf];
  for (const b of CWB_BAIRROS) if (b.length > 4 && new RegExp(`(^|[^\\wÀ-ú])${b}([^\\wÀ-ú]|$)`).test(text)) return ['Curitiba', 'PR'];
  return null;
}
export async function scanNews(env, opts = {}) {
  const now = Date.now(), log = [];
  const rr = +((await env.DB.prepare("SELECT v FROM meta WHERE k = 'rr'").first()) || { v: 0 }).v || 0;
  await env.DB.prepare("INSERT OR REPLACE INTO meta (k, v) VALUES ('rr', ?)").bind(String(rr + 1)).run();
  const others = CITIES.slice(1), oc = others[rr % others.length];
  const g = rr % 3 === 0 ? [['gnews', rr % 6 === 0 ? 'Curitiba' : oc[0], rr % 6 === 0 ? 'PR' : oc[1]]] : [];
  const jobs = opts.jobs || g.concat([['feed', FEEDS[(2 * rr) % FEEDS.length], null], ['feed', FEEDS[(2 * rr + 1) % FEEDS.length], null]]);
  const budget = { n: 6, wait: false };
  for (const [kind, target, uf0] of jobs) {
    let items = [], made = 0, fresh = 0;
    try { items = opts.items ? opts.items : await feed(kind, target, uf0); }
    catch (e) { log.push(kind + ' ' + String(target).slice(0, 40) + ': erro ' + e.message); continue; }
    for (const it of items) {
      if (now - it.date > 48 * 3600e3) continue;
      const id = await hash(it.link || it.title);
      if (await env.DB.prepare('SELECT 1 FROM seen WHERE id = ?').bind(id).first()) continue;
      fresh++;
      const text = it.title + ' . ' + (it.desc || '').slice(0, 600);
      let done = true;
      const cu = kind === 'feed' ? cityOf(text) : [target, uf0];
      if (cu && CRIME.test(it.title) && !NOT_LOCAL.test(it.title)) {
        const [city, uf] = cu;
        for (const pl of places(text, city)) {
          const g = await geocode(env, pl.q, city, uf, budget);
          if (g === undefined) { done = false; break; }
          if (g && inRegion(g.lon, g.lat)) {
            const k = kindOf(text), life = (k === 'violência' ? 48 : 24) * 3600e3;
            await env.DB.prepare('INSERT OR REPLACE INTO zones (id, lon, lat, r, kind, title, source, url, place, city, ts, expires) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
              .bind(id, g.lon, g.lat, pl.r, k, clean(it.title, 200), clean(it.source || (kind === 'feed' ? new URL(target).hostname.replace(/^www\./, '') : ''), 60), clean(it.link, 500), clean(pl.label, 80), city, it.date, it.date + life).run();
            made++; break;
          }
        }
      }
      if (done) await env.DB.prepare('INSERT OR IGNORE INTO seen (id, ts) VALUES (?, ?)').bind(id, now).run();
    }
    log.push(kind + ' ' + String(target).slice(0, 40) + ': ' + items.length + ' itens, ' + fresh + ' novos, ' + made + ' zonas');
  }
  await env.DB.prepare("INSERT OR REPLACE INTO meta (k, v) VALUES ('lastlog', ?)").bind(JSON.stringify({ ts: now, log }).slice(0, 3000)).run();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM zones WHERE expires < ?').bind(now - 3600e3),
    env.DB.prepare('DELETE FROM seen WHERE ts < ?').bind(now - 4 * 86400e3),
    env.DB.prepare('DELETE FROM geocache WHERE ts < ?').bind(now - 60 * 86400e3)
  ]);
  return log;
}
