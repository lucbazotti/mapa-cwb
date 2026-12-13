(function () {
'use strict';
var C = PALETA;
var R = { w: -49.86, s: -28.86, e: -48.54, n: -24.97 };           // Curitiba, SJP, Campo Largo, Criciúma e o trajeto
var REGION = null;                                                   // polígono da área liberada (region.json)
var API = window.CWB_API || (/^https?:$/.test(location.protocol) ? location.origin + '/api' : null);

/* ---------- armazenamento local ---------- */
var store = {
  get: function (k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};
/* ---------- conta do usuário: login obrigatório e sincronização dos dados ---------- */
var SYNC = ['cwb.tasks', 'cwb.visited', 'cwb.poivisit', 'cwb.auto', 'cwb.favs', 'cwb.exp', 'cwb.expvis', 'cwb.reveal', 'cwb.collected', 'cwb.cats2', 'cwb.catsver',
  'cwb.theme', 'cwb.group', 'cwb.myphoto', 'cwb.zonesOn', 'cwb.navmute', 'cwb.shareLoc', 'cwb.meet', 'cwb.ptab'];
var AUTH = { token: null, user: null };
try { AUTH.token = localStorage.getItem('vm.session'); AUTH.user = JSON.parse(localStorage.getItem('vm.user') || 'null'); } catch (e) {}
var dirty = {}; try { dirty = JSON.parse(localStorage.getItem('vm.dirty') || '{}') || {}; } catch (e) {}
var dirtyVer = 0, pushT = null, pushing = false;
(function () {
  var raw = store.set;
  store.set = function (k, v) { raw(k, v); if (SYNC.indexOf(k) > -1) markDirty(k); };
})();
function markDirty(k) {
  dirty[k] = ++dirtyVer; try { localStorage.setItem('vm.dirty', JSON.stringify(dirty)); } catch (e) {}
  if (!AUTH.token) return;
  clearTimeout(pushT); pushT = setTimeout(pushData, 4000);
}
function authFetch(path, body, opt) {
  opt = opt || {};
  return fetch(API + path, { method: body ? 'POST' : 'GET', keepalive: !!opt.keepalive, headers: Object.assign({ 'content-type': 'application/json' }, AUTH.token ? { 'x-session': AUTH.token } : {}), body: body ? JSON.stringify(body) : undefined })
    .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (r.status === 401 && j.auth === false) { authLost(); } if (!r.ok) { var e = new Error(j.error || ('Erro ' + r.status)); e.status = r.status; throw e; } return j; }); });
}
function pushData(final) {
  if (!AUTH.token || !API || pushing) return Promise.resolve();
  var keys = Object.keys(dirty); if (!keys.length) return Promise.resolve();
  var set = {}, vers = {}, size = 0;
  keys.forEach(function (k) { var v = localStorage.getItem(k); set[k] = v; vers[k] = dirty[k]; size += v ? v.length : 0; });
  pushing = true;
  return authFetch('/data', { set: set }, { keepalive: final && size < 60000 }).then(function () {
    keys.forEach(function (k) { if (dirty[k] === vers[k]) delete dirty[k]; });
    try { localStorage.setItem('vm.dirty', JSON.stringify(dirty)); } catch (e) {}
  }).catch(function () {}).then(function () { pushing = false; if (Object.keys(dirty).length && !final) { clearTimeout(pushT); pushT = setTimeout(pushData, 15000); } });
}
document.addEventListener('visibilitychange', function () { if (document.hidden) pushData(true); });
window.addEventListener('pagehide', function () { pushData(true); });
function authLost() {
  if (!AUTH.token) return;
  AUTH.token = null; AUTH.user = null;
  try { localStorage.removeItem('vm.session'); localStorage.removeItem('vm.user'); } catch (e) {}
  showLogin('Sua sessão terminou. Entre de novo.');
}
function applyServerData(data) {
  var changed = false;
  Object.keys(data).forEach(function (k) {
    if (SYNC.indexOf(k) < 0 || dirty[k]) return;
    var cur = localStorage.getItem(k);
    if (data[k] == null) { if (cur != null) { localStorage.removeItem(k); changed = true; } }
    else if (cur !== data[k]) { localStorage.setItem(k, data[k]); changed = true; }
  });
  return changed;
}
function uploadAll() {
  SYNC.forEach(function (k) { if (localStorage.getItem(k) != null) dirty[k] = ++dirtyVer; });
  try { localStorage.setItem('vm.dirty', JSON.stringify(dirty)); } catch (e) {}
  return pushData();
}
function afterLogin(j) {
  AUTH.token = j.token; AUTH.user = j.user;
  try { localStorage.setItem('vm.session', j.token); localStorage.setItem('vm.user', JSON.stringify(j.user)); } catch (e) {}
  return authFetch('/me').then(function (m) {
    AUTH.user = m.user; try { localStorage.setItem('vm.user', JSON.stringify(m.user)); } catch (e) {}
    var has = Object.keys(m.data || {}).length > 0;
    if (!has) {
      return uploadAll().then(function () { hideLogin(); toast('Pronto. O que estava neste aparelho agora fica guardado na sua conta.'); colInit(); });
    }
    dirty = {}; try { localStorage.setItem('vm.dirty', '{}'); } catch (e) {}
    try { localStorage.setItem('cwb.lastSync', '0'); } catch (e) {}
    applyServerData(m.data);
    sessionStorage.setItem('vm.pulled', '1');
    location.reload();
  });
}
function authStart() {
  if (!API) return;
  if (!AUTH.token) { showLogin(); return; }
  var first = Object.keys(dirty).length ? pushData() : Promise.resolve();
  first.then(function () { return authFetch('/me'); }).then(function (m) {
    AUTH.user = m.user; try { localStorage.setItem('vm.user', JSON.stringify(m.user)); } catch (e) {}
    if (!sessionStorage.getItem('vm.pulled') && applyServerData(m.data || {})) { sessionStorage.setItem('vm.pulled', '1'); location.reload(); return; }
    sessionStorage.setItem('vm.pulled', '1');
    colInit();
  }).catch(function () { colInit(); });
}
function logout() {
  var t = AUTH.token;
  pushData().then(function () {
    return t ? fetch(API + '/auth/logout', { method: 'POST', headers: { 'x-session': t } }).catch(function () {}) : null;
  }).then(function () {
    try {
      SYNC.concat(['cwb.lastSync', 'cwb.pending', 'vm.session', 'vm.user', 'vm.dirty', 'vm.col']).forEach(function (k) { localStorage.removeItem(k); });
      sessionStorage.removeItem('vm.pulled');
    } catch (e) {}
    location.reload();
  });
}

/* tela de entrada */
var loginMode = 'login', gReady = false;
function showLogin(msg) {
  var L = $('login'); if (!L) return;
  L.hidden = false; document.documentElement.classList.add('locked');
  setLoginMode(loginMode); $('lerr').textContent = msg || '';
  fetch(API + '/config').then(function (r) { return r.json(); }).then(function (c) { if (c.google) googleInit(c.google); }).catch(function () {});
}
function hideLogin() { var L = $('login'); if (L) L.hidden = true; document.documentElement.classList.remove('locked'); }
function setLoginMode(m) {
  loginMode = m;
  $('lname').parentNode.style.display = m === 'signup' ? '' : 'none';
  $('ltabin').setAttribute('aria-selected', m === 'login'); $('ltabup').setAttribute('aria-selected', m === 'signup');
  $('lgo').textContent = m === 'signup' ? 'Criar conta' : 'Entrar';
  $('lpass').setAttribute('autocomplete', m === 'signup' ? 'new-password' : 'current-password');
  $('lpasshint').style.display = m === 'signup' ? '' : 'none';
  $('lerr').textContent = '';
}
function loginSubmit(e) {
  e.preventDefault();
  var email = $('lemail').value.trim(), pass = $('lpass').value, name = $('lname').value.trim(), btn = $('lgo');
  if (!email || !pass || (loginMode === 'signup' && !name)) { $('lerr').textContent = 'Preencha todos os campos.'; return; }
  btn.disabled = true; btn.textContent = 'Aguarde…'; $('lerr').textContent = '';
  authFetch(loginMode === 'signup' ? '/auth/register' : '/auth/login', loginMode === 'signup' ? { email: email, password: pass, name: name } : { email: email, password: pass })
    .then(afterLogin)
    .catch(function (er) { $('lerr').textContent = er.message || 'Não foi possível entrar agora. Verifique a internet.'; })
    .then(function () { btn.disabled = false; btn.textContent = loginMode === 'signup' ? 'Criar conta' : 'Entrar'; });
}
function googleInit(clientId) {
  var box = $('lgoogle'); if (!box) return;
  box.style.display = '';
  var go = function () {
    if (gReady || !window.google || !google.accounts) return; gReady = true;
    google.accounts.id.initialize({ client_id: clientId, callback: function (r) {
      $('lerr').textContent = '';
      authFetch('/auth/google', { credential: r.credential }).then(afterLogin).catch(function (er) { $('lerr').textContent = er.message; });
    } });
    google.accounts.id.renderButton($('gbtn'), { theme: 'filled_black', size: 'large', shape: 'pill', text: 'continue_with', locale: 'pt-BR', width: Math.min(320, $('gbtn').clientWidth || 300) });
  };
  if (window.google && google.accounts) return go();
  var s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = go; document.head.appendChild(s);
}
function bindLogin() {
  if (!$('login')) return;
  $('lform').addEventListener('submit', loginSubmit);
  $('ltabin').onclick = function () { setLoginMode('login'); };
  $('ltabup').onclick = function () { setLoginMode('signup'); };
  $('lshow').onclick = function () { var p = $('lpass'); p.type = p.type === 'password' ? 'text' : 'password'; this.textContent = p.type === 'password' ? 'Mostrar' : 'Ocultar'; };
}
function accountHTML() {
  if (!AUTH.user) return '';
  return '<h3 class="h">Sua conta</h3><div class="it"><span class="mb" style="background:#e8458f;width:32px;height:32px;font-size:15px">' + esc((AUTH.user.name || '?').charAt(0).toUpperCase()) + '</span><span class="t">' + esc(AUTH.user.name) + '<small>' + esc(AUTH.user.email) + '</small></span></div>' +
    '<div class="info">Tarefas, favoritos, exploração, áreas desbloqueadas e colecionáveis ficam guardados na conta.</div>' +
    '<button class="btn" id="logout" style="width:100%;margin:6px 0 10px">Sair da conta</button>';
}

var visited = store.get('cwb.visited', []);
var poiVisited = store.get('cwb.poivisit', {});
var autoVisit = store.get('cwb.auto', true);
var tasks = store.get('cwb.tasks', []);
var FILTERS = [
  { k: 'cloth', n: 'Lojas de roupas', i: POI_ICONS.cloth },
  { k: 'shop', n: 'Outras lojas', i: POI_ICONS.shop },
  { k: 'market', n: 'Mercados', i: POI_ICONS.market },
  { k: 'cafe', n: 'Cafeterias', i: POI_ICONS.cafe },
  { k: 'bakery', n: 'Padarias', i: POI_ICONS.bakery },
  { k: 'icecream', n: 'Sorveterias e açaí', i: POI_ICONS.icecream },
  { k: 'pizza', n: 'Pizzarias', i: POI_ICONS.pizza },
  { k: 'hair', n: 'Barbearias e salões', i: POI_ICONS.hair },
  { k: 'carrepair', n: 'Oficinas e borracharias', i: POI_ICONS.carrepair },
  { k: 'carwash', n: 'Lava-rápidos', i: POI_ICONS.carwash },
  { k: 'atm', n: 'Caixas eletrônicos', i: POI_ICONS.atm },
  { k: 'post', n: 'Correios', i: POI_ICONS.post },
  { k: 'lottery', n: 'Lotéricas', i: POI_ICONS.lottery },
  { k: 'school', n: 'Escolas e universidades', i: POI_ICONS.school },
  { k: 'worship', n: 'Igrejas e templos', i: POI_ICONS.worship },
  { k: 'police', n: 'Delegacias e Guarda Municipal', i: POI_ICONS.police },
  { k: 'ev', n: 'Recarga de carro elétrico', i: POI_ICONS.ev },
  { k: 'bank', n: 'Bancos', i: POI_ICONS.bank },
  { k: 'food', n: 'Restaurantes', i: POI_ICONS.food },
  { k: 'burger', n: 'Fast food', i: POI_ICONS.burger },
  { k: 'fun', n: 'Lazer e recreação', i: POI_ICONS['fun-ball'] },
  { k: 'mall', n: 'Shoppings', i: POI_ICONS.mall },
  { k: 'pet', n: 'Pet shops e veterinários', i: POI_ICONS.pet },
  { k: 'bus', n: 'Pontos de ônibus e estações', i: POI_ICONS.bus },
  { k: 'pharmacy', n: 'Farmácias', i: POI_ICONS.pharmacy },
  { k: 'fuel', n: 'Postos de combustível', i: POI_ICONS.fuel },
  { k: 'hospital', n: 'Hospitais e clínicas', i: POI_ICONS.hospital },
  { k: 'gym', n: 'Academias', i: POI_ICONS.gym },
  { k: 'bar', n: 'Bares e baladas', i: POI_ICONS.bar },
  { k: 'hotel', n: 'Hotéis e pousadas', i: POI_ICONS.hotel },
  { k: 'parking', n: 'Estacionamentos', i: POI_ICONS.parking }
];
var catsOn = store.get('cwb.cats2', FILTERS.map(function (f) { return f.k; }));
if (store.get('cwb.catsver', 1) < 3) {
  ['mall', 'pet', 'bus', 'pharmacy', 'fuel', 'hospital', 'gym', 'bar', 'hotel', 'parking'].forEach(function (k) { if (catsOn.indexOf(k) < 0) catsOn.push(k); });
  store.set('cwb.cats2', catsOn); store.set('cwb.catsver', 3);
}
if (store.get('cwb.catsver', 1) < 4) {
  ['bakery', 'icecream', 'pizza', 'hair', 'carrepair', 'carwash', 'atm', 'post', 'lottery', 'school', 'worship', 'police', 'ev'].forEach(function (k) { if (catsOn.indexOf(k) < 0) catsOn.push(k); });
  store.set('cwb.cats2', catsOn); store.set('cwb.catsver', 4);
}
function saveTasks() { store.set('cwb.tasks', tasks); }

/* ---------- tipos de tarefa ---------- */
var TYPES = {
  main: { label: 'Missão principal', bg: 'ee4f9b', fg: '111111', letter: true, due: true },
  side: { label: 'Missão secundária', bg: '141518', fg: 'ee4f9b', letter: true, due: true },
  act: { label: 'Atividade', bg: '8a4fd8', fg: 'ffffff', due: true, glyphs: ['ball', 'tree', 'paw', 'fish', 'pin', 'film', 'star'] },
  place: { label: 'Lugar pessoal', bg: '2bbfae', fg: 'ffffff', glyphs: ['home', 'heart', 'car', 'user', 'work', 'star'] }
};
var TYPE_ORDER = ['main', 'side', 'act', 'place'];
tasks = tasks.filter(function (t) { return TYPES[t.type]; });
var TOUR = 'f2c230|1c2433';

/* ---------- pontos turísticos (coordenadas do OpenStreetMap) ---------- */
var LANDMARKS = [
  { n: 'Jardim Botânico', c: [-49.23866, -25.44171], g: 'greenhouse', d: 'Estufa de vidro e jardins geométricos, o cartão-postal mais conhecido da cidade.' },
  { n: 'Ópera de Arame', c: [-49.27615, -25.38450], g: 'dome', d: 'Teatro de estrutura tubular metálica, cercado por lago e pela antiga pedreira.' },
  { n: 'Museu Oscar Niemeyer', c: [-49.26728, -25.40997], g: 'eye', d: 'Museu de arte com o prédio em forma de olho, no Centro Cívico.' },
  { n: 'Torre Panorâmica', c: [-49.29440, -25.42419], g: 'tower', d: 'Torre de telecomunicações com mirante sobre a cidade.' },
  { n: 'Parque Tanguá', c: [-49.28498, -25.37969], g: 'waterfall', d: 'Antiga pedreira com cascata, túnel e mirante.' },
  { n: 'Largo da Ordem', c: [-49.27207, -25.42748], g: 'church', d: 'Centro histórico, com a igreja mais antiga da cidade e feira aos domingos.' },
  { n: 'Catedral Basílica', c: [-49.27155, -25.42882], g: 'cathedral', d: 'Catedral neogótica na Praça Tiradentes, no marco zero da cidade.' },
  { n: 'Rua 24 Horas', c: [-49.27679, -25.43509], g: 'arch', d: 'Galeria coberta com arcos metálicos e relógios.' },
  { n: 'Bosque Alemão', c: [-49.28653, -25.40563], g: 'house', d: 'Bosque com a Casa da Bruxa, trilha e mirante.' },
  { n: 'Memorial Ucraniano', c: [-49.30478, -25.40236], g: 'onion', d: 'Réplica de igreja ucraniana em madeira, no Parque Tingui.' },
  { n: 'Passeio Público', c: [-49.26733, -25.42533], g: 'gate', d: 'Primeiro parque público da cidade, com portão histórico e lagos.' },
  { n: 'Parque Barigui', c: [-49.30584, -25.41742], g: 'capy', d: 'Um dos parques mais visitados da cidade, com lago, ciclovia, trilhas e as famosas capivaras.' },
  { n: 'Aeroporto Afonso Pena', c: [-49.16736, -25.53281], g: 'plane', d: 'Principal aeroporto da região, em São José dos Pinhais.' },
  { n: 'Catedral de São José dos Pinhais', c: [-49.20458, -25.53629], g: 'cathedral', d: 'Catedral no centro de São José dos Pinhais.' },
  { n: 'Matriz de Campo Largo', c: [-49.52674, -25.45992], g: 'church', d: 'Igreja Matriz Nossa Senhora da Piedade, no centro de Campo Largo.' }
];

/* ---------- áreas de risco conhecidas (pesquisa prévia: Sesp-PR, Prefeitura, PCPR e imprensa local) ---------- */
var RISK = [];                                                       // áreas pesquisadas, com contorno pelas ruas (zones.json)
var zonePoly = store.get('cwb.zpoly', {});                            // contornos calculados para ocorrências recentes
var newsZones = store.get('cwb.zones', []);
var PARKS = [];

/* ---------- desenhos dos ícones (24x24, uma cor) ---------- */
var GL = {
  bag: '<path d="M5.5 9h13l-1.2 11H6.7z"/><path d="M9 11V7.5a3 3 0 0 1 6 0V11" fill="none" stroke="#000" stroke-width="1.8" stroke-linecap="round"/>',
  cart: '<path d="M2.5 5h2.8l2.2 10h10.2l2.3-7.5H6.4" fill="none" stroke="#000" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round"/><path d="M7 8.5h12.4l-1.7 5.5H8.2z"/><circle cx="9" cy="19" r="1.7"/><circle cx="16.5" cy="19" r="1.7"/>',
  cup: '<path d="M4.5 9.5h11v4.5a4.5 4.5 0 0 1-4.5 4.5H9a4.5 4.5 0 0 1-4.5-4.5z"/><path d="M15.5 11h1.3a2.3 2.3 0 0 1 0 4.6h-1.6" fill="none" stroke="#000" stroke-width="1.7"/><path d="M3.5 20.8h13" stroke="#000" stroke-width="1.7" stroke-linecap="round"/><path d="M8 3.2c-1 1 1 2 0 3.6M11.5 3.2c-1 1 1 2 0 3.6" fill="none" stroke="#000" stroke-width="1.4" stroke-linecap="round"/>',
  bank: '<path d="M12 2.5 2.5 7.6V9h19V7.6z"/><rect x="3.4" y="10" width="2" height="8"/><rect x="6.4" y="10" width="2" height="8"/><rect x="15.6" y="10" width="2" height="8"/><rect x="18.6" y="10" width="2" height="8"/><rect x="2.5" y="18.5" width="19" height="2.5"/><path d="M13.9 11.7c-.5-.7-1.1-1-1.9-1-1.1 0-1.9.6-1.9 1.4 0 1.9 3.9 1.2 3.9 3.2 0 .9-.9 1.5-2 1.5-.9 0-1.6-.4-2.1-1" fill="none" stroke="#000" stroke-width="1.3" stroke-linecap="round"/><path d="M12 9.8v8" stroke="#000" stroke-width="1.1"/>',
  food: '<path d="M6 3v5.5a2 2 0 0 0 4 0V3M8 3v18" fill="none" stroke="#000" stroke-width="1.6" stroke-linecap="round"/><path d="M14.8 14V3.2c2.6 1.2 3.7 4.4 3.5 10.8z"/><path d="M16.3 13v8" stroke="#000" stroke-width="2.1" stroke-linecap="round"/>',
  burger: '<path d="M4 10.5a8 6.2 0 0 1 16 0z"/><path d="M3.5 12.6c1.4 1 2.6-1 4.1 0s2.7-1 4.4 0 2.8-1 4.4 0 2.6-1 4.1 0" fill="none" stroke="#000" stroke-width="1.5" stroke-linecap="round"/><rect x="4" y="14.2" width="16" height="2.6" rx="1.3"/><path d="M4.5 18.2h15v.6a2.4 2.4 0 0 1-2.4 2.4H6.9a2.4 2.4 0 0 1-2.4-2.4z"/>',
  shirt: '<path d="M8.5 3 3 6l2 4.5 2-1V21h10V9.5l2 1L21 6l-5.5-3c-.4 1.6-1.8 2.6-3.5 2.6S8.9 4.6 8.5 3z"/>',
  tree: '<path d="M12 2 6 10h3l-4 6h6v5h2v-5h6l-4-6h3z"/>',
  paw: '<circle cx="6.8" cy="9.5" r="2.2"/><circle cx="10.5" cy="5.6" r="2.2"/><circle cx="15" cy="5.8" r="2.2"/><circle cx="18.3" cy="9.8" r="2.1"/><path d="M12 11c-3 0-6 4.5-6 7 0 2 1.6 2.8 3.4 2.3 1-.3 1.8-.6 2.6-.6s1.6.3 2.6.6C16.4 20.8 18 20 18 18c0-2.5-3-7-6-7z"/>',
  film: '<path fill-rule="evenodd" d="M3 5h18v14H3zM5 7v2h2V7zm0 4v2h2v-2zm0 4v2h2v-2zm12-8v2h2V7zm0 4v2h2v-2zm0 4v2h2v-2zM9 7v10h6V7z"/>',
  ball: '<path fill-rule="evenodd" d="M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zm0 3a6 6 0 1 0 0 12 6 6 0 0 0 0-12zm0 3a3 3 0 1 1 0 6 3 3 0 0 1 0-6z"/>',
  fish: '<path d="M2 12c3-5 9-6.5 14-3l5-3v12l-5-3c-5 3.5-11 2-14-3z"/>',
  pin: '<path d="M12 2c1.6 0 2.4 1.4 2.2 3.2-.1 1.1-.8 1.8-.8 2.8 0 1.3 2.6 3.2 2.6 7 0 3-1.5 6-4 6s-4-3-4-6c0-3.8 2.6-5.7 2.6-7 0-1-.7-1.7-.8-2.8C9.6 3.4 10.4 2 12 2z"/>',
  home: '<path d="M12 3 2.5 11h2.5v10h5.5v-6h3v6H19V11h2.5z"/>',
  heart: '<path d="M12 21s-8.5-5.3-8.5-11.2A4.8 4.8 0 0 1 12 7a4.8 4.8 0 0 1 8.5 2.8C20.5 15.7 12 21 12 21z"/>',
  car: '<path fill-rule="evenodd" d="M5 11l1.8-4.6A2 2 0 0 1 8.7 5h6.6a2 2 0 0 1 1.9 1.4L19 11c1.2.3 2 1.3 2 2.5V18h-2v1.5a1.5 1.5 0 0 1-3 0V18H8v1.5a1.5 1.5 0 0 1-3 0V18H3v-4.5c0-1.2.8-2.2 2-2.5zm2.2 0h9.6l-1.3-3.6H8.5z"/>',
  user: '<circle cx="12" cy="7.5" r="4"/><path d="M4 21c0-4.4 3.6-7.5 8-7.5s8 3.1 8 7.5z"/>',
  work: '<path fill-rule="evenodd" d="M9 4h6a1.5 1.5 0 0 1 1.5 1.5V7H21v12H3V7h4.5V5.5A1.5 1.5 0 0 1 9 4zm0 1.8V7h6V5.8z"/>',
  star: '<path d="m12 2.5 2.9 6 6.6.8-4.9 4.5 1.3 6.5L12 17l-5.9 3.3 1.3-6.5-4.9-4.5 6.6-.8z"/>',
  hourglass: '<path d="M6 2h12v2h-1v3.5c0 1.6-1.4 3.2-3.2 4.5 1.8 1.3 3.2 2.9 3.2 4.5V20h1v2H6v-2h1v-3.5c0-1.6 1.4-3.2 3.2-4.5C8.4 10.7 7 9.1 7 7.5V4H6z"/>',
  alert: '<path fill-rule="evenodd" d="M12 2.5 22 20.5H2zM11 9v6h2V9zm0 7.5v2h2v-2z"/>',
  greenhouse: '<path fill-rule="evenodd" d="M12 3c-3.6 0-6 2.8-6 6.5V12H3v9h18v-9h-3V9.5C18 5.8 15.6 3 12 3zM11.2 6v15h1.6V6zM7.6 13v8h1.4v-8zm7.4 0v8h1.4v-8z"/>',
  dome: '<path d="M2.5 20.5h19M4 20.5a8 9.5 0 0 1 16 0M8 20.5a4 9.5 0 0 1 8 0M12 11v9.5M5.4 15.5h13.2" fill="none" stroke="#000" stroke-width="1.7"/>',
  eye: '<path fill-rule="evenodd" d="M2 11c3-4.2 6.5-6 10-6s7 1.8 10 6c-3 3.4-6.5 5-10 5s-7-1.6-10-5zm10-3a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"/><circle cx="12" cy="11" r="1.4"/><path d="M10.8 15.5h2.4V21h-2.4z"/><path d="M8 21h8v1.2H8z"/>',
  tower: '<path d="M11 2h2v3h1.5v2H14l1.5 14h-7L10 7h-.5V5H11z"/><path d="M8.5 8.5h7v2.5h-7z"/>',
  waterfall: '<path d="M3 3h18v4H3z"/><path d="M7 8v8M10.5 8v9.5M14 8v9.5M17.5 8v8" stroke="#000" stroke-width="1.8" stroke-linecap="round" fill="none"/><path d="M3 19c3-1.5 6-1.5 9 0s6 1.5 9 0v2H3z"/>',
  church: '<path d="M11 1.5h2v2h1.5V5H13v2.2l3 2.3V21H8V9.5l3-2.3V5H9.5V3.5H11z"/><path d="M3 13h4v8H3zM17 13h4v8h-4z"/>',
  cathedral: '<path d="M3 21V9l2.5-4L8 9v2h8V9l2.5-4L21 9v12h-7v-4a2 2 0 0 0-4 0v4z"/>',
  arch: '<path d="M3 21V11a9 9 0 0 1 18 0v10h-3V11a6 6 0 0 0-12 0v10z"/><circle cx="12" cy="11" r="2.6"/>',
  house: '<path d="M12 2 4 13h2.5v8h11v-8H20z"/>',
  onion: '<path d="M12 2c.6 1.6 3.5 3 3.5 6 0 1.4-.7 2.3-1.5 3H16v10H8V11h2c-.8-.7-1.5-1.6-1.5-3 0-3 2.9-4.4 3.5-6z"/>',
  gate: '<path d="M3 21V6h3v15zM18 21V6h3v15zM6 8c2-2 10-2 12 0v2c-2-1.5-10-1.5-12 0z"/><path d="M8.5 11v10M12 10.5V21M15.5 11v10" stroke="#000" stroke-width="1.6" fill="none"/>',
  capy: '<path d="M2.5 15.2c0-4.1 3.9-6.9 9.2-6.9 2.3 0 4.1.4 5.5 1.1l1-1.3c.4-.5 1.1-.6 1.6-.1l.5.5c.3.3.3.8 0 1.1l-.6.8c1.2.8 1.9 2 1.9 3.3 0 1.2-1 2.1-2.2 2.1h-.6l.5 2.6h-2.1l-.7-2.4H9.1l-.7 2.4H6.3l.4-2.6c-2.6-.5-4.2-1.4-4.2-2.6z"/><circle cx="18.6" cy="11.6" r=".8" fill="#fff"/>',
  mall: '<path d="M3 4h18l1.5 5a3 3 0 0 1-5.5 1.5A3 3 0 0 1 12 11a3 3 0 0 1-5 0 3 3 0 0 1-5.5-1.5z"/><path d="M4.5 12.5V21h15v-8.5" fill="none" stroke="#000" stroke-width="2"/><path d="M10 21v-5h4v5z"/>',
  bus: '<path fill-rule="evenodd" d="M5 3h14a2 2 0 0 1 2 2v12h-1v2.5a1.5 1.5 0 0 1-3 0V17H7v2.5a1.5 1.5 0 0 1-3 0V17H3V5a2 2 0 0 1 2-2zm1 3v5h12V6zm1 7.2a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6zm10 0a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6z"/>',
  pharmacy: '<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/>',
  fuel: '<path fill-rule="evenodd" d="M4 3h10v18H4zm2 2v5h6V5z"/><path d="M14 8h2l3 3v7a1.5 1.5 0 0 1-3 0v-4h-2" fill="none" stroke="#000" stroke-width="1.8" stroke-linejoin="round"/>',
  hospital: '<path fill-rule="evenodd" d="M4 3h16v18H4zm4 3v12h2.5v-4.8h3V18H16V6h-2.5v4.8h-3V6z"/>',
  gym: '<path d="M1.5 10H4V7h3v10H4v-3H1.5zM22.5 10H20V7h-3v10h3v-3h2.5zM7 11h10v2H7z"/>',
  bar: '<path d="M4 4h16l-7 8v6h4v2H7v-2h4v-6z"/>',
  hotel: '<path d="M2 6h2v7h18v6h-2v-2H4v2H2z"/><circle cx="7.5" cy="9.5" r="2"/><path d="M11 8h8a3 3 0 0 1 3 3v1H11z"/>',
  parking: '<path fill-rule="evenodd" d="M4 3h16v18H4zm5 3v12h2.6v-4h2.2a4 4 0 0 0 0-8zm2.6 2.4h2a1.6 1.6 0 0 1 0 3.2h-2z"/>',
  bread: '<path fill-rule="evenodd" d="M3 12c0-4 4-7 9-7s9 3 9 7c0 1.2-.8 2-1.8 2.2V19H4.8v-4.8C3.8 14 3 13.2 3 12zm5.2-4.4-1.7 3.6 1.4.6 1.7-3.6zm3.9-.6-1.4 3.8 1.4.5 1.4-3.8zm4.1.6-1.7 3.6 1.4.6 1.7-3.6z"/>',
  icecream: '<circle cx="12" cy="7.8" r="5"/><path d="M7.4 11.2h9.2L12 22.2z"/>',
  pizza: '<path fill-rule="evenodd" d="M12 22 2.8 5.6C5.5 3.9 8.6 3 12 3s6.5.9 9.2 2.6zM8.8 8.6a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2zm5.8 1.2a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2zM12 14.6a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8z"/>',
  scissors: '<circle cx="6.5" cy="17.5" r="3" fill="none" stroke="#000" stroke-width="2.2"/><circle cx="17.5" cy="17.5" r="3" fill="none" stroke="#000" stroke-width="2.2"/><path d="M8.4 15.2 18 2.5M15.6 15.2 6 2.5" stroke="#000" stroke-width="2.4" stroke-linecap="round"/>',
  wrench: '<path d="M21.3 6.4a5.4 5.4 0 0 1-7.1 6.1l-8 8a2.1 2.1 0 0 1-3-3l8-8A5.4 5.4 0 0 1 17.6 2.7l-3.2 3.2.6 3 3 .6z"/>',
  carwash: '<path d="M7 1.8C6 3.4 5.2 4.4 5.2 5.3a1.8 1.8 0 0 0 3.6 0c0-.9-.8-1.9-1.8-3.5zM12 1C11 2.6 10.2 3.6 10.2 4.5a1.8 1.8 0 0 0 3.6 0c0-.9-.8-1.9-1.8-3.5zM17 1.8C16 3.4 15.2 4.4 15.2 5.3a1.8 1.8 0 0 0 3.6 0c0-.9-.8-1.9-1.8-3.5z"/><path fill-rule="evenodd" d="M5 14l1.5-3.4A1.6 1.6 0 0 1 8 9.5h8a1.6 1.6 0 0 1 1.5 1.1L19 14c1.2.2 2 1.1 2 2.2V20h-2v1a1.3 1.3 0 0 1-2.6 0v-1H7.6v1A1.3 1.3 0 0 1 5 21v-1H3v-3.8c0-1.1.8-2 2-2.2zm2.4-.1h9.2l-1-2.6H8.4z"/>',
  atm: '<rect x="2.5" y="5" width="19" height="14" rx="2" fill="none" stroke="#000" stroke-width="1.9"/><path d="M14.8 9.4c-.5-.8-1.5-1.3-2.8-1.3-1.6 0-2.7.8-2.7 1.9s1 1.7 2.7 2.1 2.9.9 2.9 2.1-1.2 2-2.9 2c-1.4 0-2.5-.5-3-1.4M12 6.4v11.2" fill="none" stroke="#000" stroke-width="1.7" stroke-linecap="round"/>',
  mail: '<path fill-rule="evenodd" d="M2.5 5h19v14h-19zm2.4 2 7.1 5.6L19.1 7z"/>',
  clover: '<circle cx="12" cy="6.8" r="3.7"/><circle cx="6.8" cy="12" r="3.7"/><circle cx="17.2" cy="12" r="3.7"/><circle cx="12" cy="17.2" r="3.7"/><path d="M14.5 15.5c1.5 2.5 3.4 4.4 6 5.6" fill="none" stroke="#000" stroke-width="1.8" stroke-linecap="round"/>',
  school: '<path d="M12 3.5 1.5 8.6 12 13.8l10.5-5.2z"/><path d="M5.8 11.2v4.6c1.7 1.6 3.9 2.5 6.2 2.5s4.5-.9 6.2-2.5v-4.6L12 14.3z"/><path d="M21 9.2v6.3" stroke="#000" stroke-width="1.7" stroke-linecap="round"/>',
  worship: '<path d="M11 1.5h2V4h2.2v2H13v2.2l5 3.8V21h-4.2v-4.5a1.8 1.8 0 0 0-3.6 0V21H6v-9l5-3.8V6H8.8V4H11z"/>',
  police: '<path fill-rule="evenodd" d="M12 2 4 5v6c0 5 3.4 9.2 8 11 4.6-1.8 8-6 8-11V5zm0 4.6 1.5 3 3.3.5-2.4 2.3.6 3.3-3-1.6-3 1.6.6-3.3-2.4-2.3 3.3-.5z"/>',
  bolt: '<path d="M13.8 1.8 4.5 13.6H11l-1.6 8.6 9.3-11.8h-6.5z"/>',
  flag: '<path d="M5 2h2v20H5z"/><path d="M8 3h11l-2.6 4.2L19 11.5H8z"/>',
  trophy: '<path d="M7 3h10v2h3.5v2.5c0 2.6-2 4.6-4.4 4.9-.8 1.6-2.2 2.7-3.9 3V18h3.3v2.5H8.5V18h3.3v-2.6c-1.7-.3-3.1-1.4-3.9-3C5.5 12.1 3.5 10.1 3.5 7.5V5H7zm-1.5 4v.5c0 1.2.7 2.2 1.7 2.7C7.1 9.6 7 9 7 8.3V7zm13 0H17v1.3c0 .7-.1 1.3-.2 1.9 1-.5 1.7-1.5 1.7-2.7z"/>',
  plane: '<path d="M21 15.5v-2L13.5 9V4a1.5 1.5 0 0 0-3 0v5L3 13.5v2l7.5-2.3V18l-2 1.5V21l3.5-1 3.5 1v-1.5l-2-1.5v-4.8z"/>'
};
var GIMG = {};
function loadImg(src) { return new Promise(function (ok, no) { var i = new Image(96, 96); i.onload = function () { ok(i); }; i.onerror = no; i.src = src; }); }
function glyphSrc(inner) {
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 24 24" fill="#000">' + inner + '</svg>');
}

/* ícone = "ic|fundo|desenho|letra-ou-desenho|ampulheta" */
var tintCv = document.createElement('canvas'); tintCv.width = tintCv.height = 96;
var iconCache = {};
function lum(hex) { var n = parseInt(hex, 16); return (0.299 * (n >> 16) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255; }
function drawGlyph(x, name, color, gx, gy, gs) {
  var img = GIMG[name]; if (!img) return;
  var t = tintCv.getContext('2d');
  t.globalCompositeOperation = 'source-over'; t.clearRect(0, 0, 96, 96); t.drawImage(img, 0, 0, 96, 96);
  t.globalCompositeOperation = 'source-in'; t.fillStyle = color; t.fillRect(0, 0, 96, 96); t.globalCompositeOperation = 'source-over';
  x.drawImage(tintCv, gx, gy, gs, gs);
}
var PIN = 'M7 2h20a5 5 0 0 1 5 5v20a5 5 0 0 1-5 5h-6l-4 5-4-5H7a5 5 0 0 1-5-5V7a5 5 0 0 1 5-5z';
function makeIcon(id) {
  if (iconCache[id]) return iconCache[id];
  var p = id.split('|'), bg = p[1], fg = '#' + p[2], g = p[3], h = p[4] === '1';
  var S = 2, W = 38, H = 44, cv = document.createElement('canvas'); cv.width = W * S; cv.height = H * S;
  var x = cv.getContext('2d'); x.scale(S, S); x.translate(2, 2);
  var path = new Path2D(PIN);
  x.shadowColor = 'rgba(0,0,0,.45)'; x.shadowBlur = 3; x.shadowOffsetY = 2;
  x.fillStyle = '#' + bg; x.fill(path); x.shadowColor = 'transparent';
  var L = lum(bg);
  x.lineWidth = 1.2; x.strokeStyle = L > 0.85 ? '#1c2433' : L < 0.15 ? fg : 'rgba(255,255,255,.9)'; x.stroke(path);
  if (p[5] === 'f') { x.lineWidth = 2.8; x.strokeStyle = '#2bbfae'; x.stroke(path); }
  if (g.indexOf('L:') === 0) {
    x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle';
    var txt = g.slice(2); x.font = '700 ' + (txt.length > 1 ? 14 : 18) + 'px Oswald, "Arial Narrow", Arial, sans-serif';
    x.fillText(txt, 17, 18);
  } else drawGlyph(x, g, fg, 5, 5, 24);
  if (h) {
    x.beginPath(); x.arc(31, 3, 5.4, 0, Math.PI * 2); x.fillStyle = '#ffffff'; x.fill();
    x.lineWidth = 1.1; x.strokeStyle = '#1c2433'; x.stroke();
    drawGlyph(x, 'hourglass', '#1c2433', 27.4, -0.6, 7.2);
  }
  var out = { cv: cv, data: x.getImageData(0, 0, cv.width, cv.height), url: null };
  iconCache[id] = out; return out;
}
function iconURL(id) { var o = makeIcon(id); if (!o.url) o.url = o.cv.toDataURL(); return o.url; }

/* ---------- utilidades ---------- */
var $ = function (id) { return document.getElementById(id); };
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function dist(a, b) {
  var r = Math.PI / 180, dLat = (b[1] - a[1]) * r, dLon = (b[0] - a[0]) * r;
  var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 12742000 * Math.asin(Math.sqrt(h));
}
function fmtDist(m) { return m < 1000 ? Math.round(m / 5) * 5 + ' m' : (m / 1000).toFixed(m < 10000 ? 1 : 0).replace('.', ',') + ' km'; }
function fmtTime(s) { var m = Math.round(s / 60); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; }
var toastT;
function toast(msg) { var t = $('toast'); t.textContent = msg; t.style.display = 'block'; clearTimeout(toastT); toastT = setTimeout(function () { t.style.display = 'none'; }, 3200); }
function centroid(g) {
  var ring = g.type === 'Polygon' ? g.coordinates[0] : g.type === 'MultiPolygon' ? g.coordinates[0][0] : null;
  if (!ring) return null;
  var x = 0, y = 0; ring.forEach(function (p) { x += p[0]; y += p[1]; });
  return [x / ring.length, y / ring.length];
}
function keyOf(g) { var c = centroid(g); return c ? c[0].toFixed(5) + ',' + c[1].toFixed(5) : null; }
function rnd(g) {
  var f = function (a) { return typeof a[0] === 'number' ? [+a[0].toFixed(6), +a[1].toFixed(6)] : a.map(f); };
  return { type: g.type, coordinates: f(g.coordinates) };
}
function pad(n) { return (n < 10 ? '0' : '') + n; }
function parseDue(s) { if (!s) return null; var m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)/.exec(s); return m ? new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5]) : null; }
var WD = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
function fmtDate(d) { return WD[d.getDay()] + ', ' + pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + ' às ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
function left(ms) {
  var a = Math.abs(ms), m = Math.round(a / 60000), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mi = m % 60;
  var s = d ? d + ' d ' + h + ' h' : h ? h + ' h ' + mi + ' min' : mi + ' min';
  return ms >= 0 ? 'faltam ' + s : 'expirou há ' + s;
}
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

/* ---------- ícones de tarefa ---------- */
function taskIcon(t, forceH) {
  var T = TYPES[t.type];
  if (t.type === 'danger') return 'ic|' + T.bg + '|' + T.fg + '|alert|0';
  var g = T.letter ? 'L:' + ((t.letter || (t.who || t.title || '?').trim().charAt(0) || '?').toUpperCase()) : (t.glyph || T.glyphs[0]);
  return 'ic|' + T.bg + '|' + T.fg + '|' + g + '|' + ((forceH || (T.due && t.due)) ? 1 : 0);
}
function isExpired(t) { var d = parseDue(t.due); return !!(d && d < new Date()); }

/* ---------- mapa ---------- */
var quietStart = false, map, me = null, meMarker = null, watchId = null, follow = false, pendingFly = false, wpMarker = null;

Promise.all(Object.keys(GL).map(function (n) { return loadImg(glyphSrc(GL[n])).then(function (i) { GIMG[n] = i; }); }))
  .catch(function () {}).then(function () { return document.fonts && document.fonts.load ? document.fonts.load('700 18px Oswald').catch(function () {}) : 0; })
  .then(function () { return fetch('region.json').then(function (r) { return r.json(); }).then(function (g) { REGION = g; }).catch(function () {}); })
  .then(function () { return fetch('parks.json').then(function (r) { return r.json(); }).then(function (z) { PARKS = z; }).catch(function () {}); })
  .then(function () { return fetch('zones.json').then(function (r) { return r.json(); }).then(function (z) { RISK = z; }).catch(function () {}); })
  .then(start);

function start() {
  if (!window.maplibregl) { $('bootmsg').textContent = 'Sem conexão. Abra o app com internet ao menos uma vez.'; return; }
  themeNow = themeMode === 'auto' ? (isNight() ? 'noite' : 'dia') : themeMode; C = themeNow === 'noite' ? NOITE : PALETA;
  document.documentElement.classList.toggle('night', themeNow === 'noite');
  map = new maplibregl.Map({
    container: 'map', style: buildStyle(C), bounds: [[R.w, R.s], [R.e, R.n]], fitBoundsOptions: { padding: { top: 80, bottom: 90, left: 24, right: 24 } },
    minZoom: 3.5, maxZoom: 19, maxPitch: 0, pitchWithRotate: false, dragRotate: true,
    maxBounds: [[-80, -38], [-28, 9]], attributionControl: false
  });
  map.touchPitch.disable(); window.cwbMap = map;
  map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
  map.on('styleimagemissing', function (e) {
    if (e.id && e.id.indexOf('ic|') === 0 && !map.hasImage(e.id)) map.addImage(e.id, makeIcon(e.id).data, { pixelRatio: 2 });
  });
  map.on('load', function () {
    $('boot').style.opacity = 0; setTimeout(function () { $('boot').style.display = 'none'; }, 450);
    renderVisited(); applyCats(); renderTour(); renderFavs(); renderMeet(); loadBairros(); if (revKeys.length) setTimeout(buildMask, 300); renderParks(); renderTasks(); setupOverture(); drawMask(); autoLocate(); renderZones(); loadZones(); groupBoot();
    applyTheme(true);
    if (!zonesOn) ['danger', 'danger-line'].forEach(function (l) { map.setLayoutProperty(l, 'visibility', 'none'); });
  });
  map.on('idle', refineZones);
  map.on('error', function (e) { if (e && e.error && /fetch|network|Failed/i.test(String(e.error.message))) netWarn(); });
  setTimeout(function () { if ($('boot').style.display !== 'none') $('bootmsg').textContent = 'Ainda carregando… verifique a internet.'; }, 9000);
  $('holder').appendChild($('leg')); $('holder').appendChild($('grp'));
  bindMap(); bindUI(); renderLegend();
  setInterval(function () { if (map.loaded()) { renderTasks(); renderZones(); } if (panelOpen() && (ptab === 'missoes' || ptab === 'zonas')) renderPanel(); }, 60000);
  setInterval(loadZones, 5 * 60000);
  setInterval(function () { applyTheme(false); }, 60000);
}
var warned = false;
function netWarn() { if (!warned) { warned = true; toast('Sem internet: parte do mapa pode não aparecer'); } }

/* ---------- Overture Maps: construções e estabelecimentos extras ---------- */
var OV_REL = '2026-11-18.0', ovOn = false, ovErr = '', diagSent = false;
function BLD() { return map.getLayer('obld') ? ['bld', 'obld'] : ['bld']; }
function setupOverture() {
  if (!window.pmtiles || !maplibregl.addProtocol) return;
  try { var proto = new pmtiles.Protocol(); maplibregl.addProtocol('pmtiles', proto.tile); } catch (e) { return; }
  var getRel = API ? fetch(API + '/overture').then(function (r) { return r.json(); }).then(function (j) { return j.release || OV_REL; }).catch(function () { return OV_REL; }) : Promise.resolve(OV_REL);
  getRel.then(function (rel) {
    var base = 'https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/tiles/' + rel + '/';
    try {
      map.addSource('ovb', { type: 'vector', url: 'pmtiles://' + base + 'buildings.pmtiles' });
      map.addSource('ovp', { type: 'vector', url: 'pmtiles://' + base + 'places.pmtiles' });
      map.addLayer({ id: 'obld-shade', type: 'fill', source: 'ovb', 'source-layer': 'building', minzoom: 14,
        paint: { 'fill-color': C.bldShade, 'fill-translate': [1.2, 1.8], 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0, 15, 1] } }, 'vis');
      map.addLayer({ id: 'obld', type: 'fill', source: 'ovb', 'source-layer': 'building', minzoom: 13,
        paint: { 'fill-color': C.bld, 'fill-outline-color': C.bldEdge, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 13, 0, 14.5, 1] } }, 'vis');
      map.addLayer({ id: 'opoi', type: 'symbol', source: 'ovp', 'source-layer': 'place', minzoom: 14.5,
        filter: ['!=', OV_CAT, ''],
        layout: { 'icon-image': ['step', ['zoom'], ['match', OV_CAT, ['shop', 'bus', 'parking', 'atm'], '', OV_ICON], 16, OV_ICON], 'icon-anchor': 'bottom', 'icon-size': ['interpolate', ['linear'], ['zoom'], 15, 0.8, 17, 1], 'icon-padding': 7,
          'text-field': ['step', ['zoom'], '', 17, ['coalesce', ['get', '@name'], '']], 'text-font': ['Noto Sans Bold'], 'text-size': 11, 'text-anchor': 'top', 'text-offset': [0, 0.3], 'text-optional': true, 'text-max-width': 9 },
        paint: { 'text-color': '#1c2433', 'text-halo-color': '#f4f6f9', 'text-halo-width': 1.5 } }, 'parks');
      ovOn = true; applyCats();
    } catch (e) { ovErr = String(e && e.message || e); }
  });
  map.on('error', function (e) { if (e && e.sourceId && String(e.sourceId).indexOf('ov') === 0) ovErr = String(e.error && e.error.message || e.error || 'erro'); });
  map.on('idle', ovDiag);
}
function ovDiag() {
  if (diagSent || !API || !ovOn || map.getZoom() < 15) return;
  diagSent = true;
  setTimeout(function () {
    var b = [], p = [];
    try { b = map.querySourceFeatures('ovb', { sourceLayer: 'building' }); p = map.querySourceFeatures('ovp', { sourceLayer: 'place' }); } catch (e) { ovErr = String(e.message || e); }
    var sample = p.slice(0, 3).map(function (f) { var o = {}; Object.keys(f.properties).forEach(function (k) { o[k] = String(f.properties[k]).slice(0, 140); }); return o; });
    var osmB = 0; try { osmB = map.querySourceFeatures('om', { sourceLayer: 'building' }).length; } catch (e) {}
    fetch(API + '/diag', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ z: map.getZoom(), c: map.getCenter(), ovBuildings: b.length, osmBuildings: osmB, ovPlaces: p.length, shownPlaces: map.queryRenderedFeatures({ layers: ['opoi'] }).length, err: ovErr, sample: sample }) }).catch(function () {});
  }, 2500);
}
function showOvPoi(f) {
  var p = f.properties, ll = f.geometry.coordinates;
  var raw = String(p.taxonomy || p.categories || ''), m = /"primary"\s*:\s*"([^"]+)"/.exec(raw), prim = m ? m[1] : (p.basic_category || '');
  var name = p['@name'] || 'Estabelecimento';
  var key = ovKey(raw.slice(0, raw.indexOf('altern') > -1 ? raw.indexOf('altern') : raw.length) || prim);
  showCard({ sel: { c: ll, pin: true }, icon: POI_ICONS[key] || POI_ICONS.shop, title: name, sub: prim ? prim.replace(/_/g, ' ') : 'Estabelecimento',
    color: catTint(key)[0], avBg: catTint(key)[1],
    rows: distRow(ll).concat(ovAddr(p) ? [['Endereço', ovAddr(p)]] : []).concat(ovPhone(p) ? [['Telefone', ovPhone(p)]] : []),
    actions: [{ label: 'Iniciar trajeto', primary: true, fn: function () { routeTo(ll, name); } }, favAction(name, ll, key, POI_ICONS[key] || POI_ICONS.shop, function () { showOvPoi(f); }), createHere(ll, name)].concat(meetActs(ll, name)) });
}
function ovAddr(p) { try { var a = JSON.parse(p.addresses || '[]')[0]; return a ? [a.freeform, a.locality].filter(Boolean).join(', ') : ''; } catch (e) { return ''; } }
function ovPhone(p) { try { var t = JSON.parse(p.phones || '[]')[0] || ''; var m = /^\+55(\d{2})(\d{4,5})(\d{4})$/.exec(t); return m ? '(' + m[1] + ') ' + m[2] + '-' + m[3] : t; } catch (e) { return ''; } }
function ovKey(prim) {
  var t = String(prim || '');
  var has = function (arr) { return arr.some(function (x) { return t.indexOf(x) > -1; }); };
  for (var nk in OVW_NEW) if (has(OVW_NEW[nk])) return nk;
  if (has(OVW.burger)) return 'burger'; if (has(OVW.cafe)) return 'cafe'; if (has(OVW.food)) return 'food'; if (has(OVW.bank)) return 'bank';
  if (has(OVW.market)) return 'market'; if (has(OVW.cloth)) return 'cloth';
  for (var g in OVW.fun) if (has(OVW.fun[g])) return 'fun-' + g;
  if (has(OVW.shop)) return 'shop'; return 'shop';
}

/* ---------- limites da região ---------- */
function signedArea(r) { var a = 0; for (var i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] - r[i][0]) * (r[j][1] + r[i][1]); return a; }
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
/* ---------- desbloqueio do mapa conforme você se move ---------- */
var REV_R = 3000, revKeys = store.get('cwb.reveal', []), revSet = {}, revSkip = {}, revU = null, revPending = [], revT = null, lastRevPt = null, revToast = false;
revKeys.forEach(function (k) { revSet[k] = 1; });
function circleRing(c, r, n) {
  var k = Math.cos(c[1] * Math.PI / 180) * 111320, o = [];
  for (var i = 0; i <= n; i++) { var a = 2 * Math.PI * (i % n) / n; o.push([c[0] + r * Math.cos(a) / k, c[1] + r * Math.sin(a) / 110540]); }
  return o;
}
function revKeyOf(c) { return Math.round(c[0] * 100) + ',' + Math.round(c[1] * 100); }
function revCenter(k) { var p = k.split(','); return [p[0] / 100, p[1] / 100]; }
function revealCell(c) {
  var k = revKeyOf(c); if (revSet[k] || revSkip[k]) return;
  var cc = revCenter(k);
  if (REGION && circleRing(cc, REV_R, 8).every(function (p) { return inRegionPoly(p); })) { revSkip[k] = 1; return; }
  revSet[k] = 1; revKeys.push(k); revPending.push(k); store.set('cwb.reveal', revKeys);
  if (!revToast && !inRegionPoly(c)) { revToast = true; toast('Desbloqueando o mapa por onde você passa'); }
  clearTimeout(revT); revT = setTimeout(buildMask, 1200);
}
function revealPath(c) {
  if (!c) return;
  if (lastRevPt) {
    var d = dist(lastRevPt, c);
    if (d < 300) return;
    if (d < 80000) { var n = Math.ceil(d / 700); for (var i = 1; i < n; i++) revealCell([lastRevPt[0] + (c[0] - lastRevPt[0]) * i / n, lastRevPt[1] + (c[1] - lastRevPt[1]) * i / n]); }
  }
  revealCell(c); lastRevPt = c.slice();
}
function isUnlocked(c) {
  if (inRegionPoly(c)) return true;
  var cx = Math.round(c[0] * 100), cy = Math.round(c[1] * 100);
  for (var dx = -3; dx <= 3; dx++) for (var dy = -3; dy <= 3; dy++) { var k = (cx + dx) + ',' + (cy + dy); if (revSet[k] && dist(revCenter(k), c) < REV_R) return true; }
  return false;
}
function buildMask() {
  if (!revKeys.length || !REGION) return drawMask();
  needJsts(function () {
    try {
      var rd = new jsts.io.GeoJSONReader(), wr = new jsts.io.GeoJSONWriter(), gf = new jsts.geom.GeometryFactory();
      var circ = function (k) { return rd.read({ type: 'Polygon', coordinates: [circleRing(revCenter(k), REV_R, 40)] }); };
      if (!revU) revU = gf.createGeometryCollection([rd.read(REGION.geometry)].concat(revKeys.map(circ))).union();
      else if (revPending.length) revU = revU.union(gf.createGeometryCollection(revPending.map(circ)).union());
      revPending = [];
      var g = wr.write(revU), polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
      var world = [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]], ws = signedArea(world) > 0;
      var outer = [world], islands = [];
      polys.forEach(function (pg) {
        var ext = pg[0].slice(); if ((signedArea(ext) > 0) === ws) ext.reverse(); outer.push(ext);
        pg.slice(1).forEach(function (h) { h = h.slice(); if ((signedArea(h) > 0) !== ws) h.reverse(); islands.push([h]); });
      });
      map.getSource('mask').setData({ type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: [outer].concat(islands) } });
    } catch (e) { drawMask(); }
  });
}
function drawMask() {
  var world = [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]];
  var holes = REGION ? [REGION.geometry.coordinates[0].slice()] : [[[R.w, R.s], [R.e, R.s], [R.e, R.n], [R.w, R.n], [R.w, R.s]]];
  var ws = signedArea(world);
  holes.forEach(function (h) { if ((signedArea(h) > 0) === (ws > 0)) h.reverse(); });
  map.getSource('mask').setData({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [world].concat(holes) } });
}
function inRegionPoly(c) {
  if (!REGION) return inRegion(c);
  var ring = REGION.geometry.coordinates[0], ins = false;
  for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    var xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
    if (((yi > c[1]) !== (yj > c[1])) && (c[0] < (xj - xi) * (c[1] - yi) / (yj - yi) + xi)) ins = !ins;
  }
  return ins;
}

/* ---------- zonas de risco ---------- */
function hexagon(c, R) {
  var k = Math.cos(c[1] * Math.PI / 180) * 111320, ring = [];
  for (var i = 0; i <= 6; i++) { var a = 2 * Math.PI * (i % 6) / 6 + 0.3; ring.push([c[0] + R * Math.cos(a) / k, c[1] + R * Math.sin(a) / 110540]); }
  return ring;
}
function renderZones() {
  if (!map || !map.getSource('danger')) return;
  var now = Date.now();
  newsZones = newsZones.filter(function (z) { return z.expires > now; });
  var f = RISK.map(function (z, i) { return { type: 'Feature', properties: { zs: i, op: 0.28 }, geometry: { type: 'Polygon', coordinates: [z.g] } }; })
    .concat(newsZones.map(function (z) {
      var ring = zonePoly[z.id] || hexagon([z.lon, z.lat], z.r);
      return { type: 'Feature', properties: { zn: z.id, op: 0.4 }, geometry: { type: 'Polygon', coordinates: [ring] } };
    }));
  zoneFeats = f; f.forEach(function (x) { x.bb = ringBB(x.geometry.coordinates[0]); });
  map.getSource('danger').setData({ type: 'FeatureCollection', features: f });
}
/* contorno pelas ruas para ocorrências novas, calculado com as ruas já carregadas no mapa */
var jstsState = 0;
function needJsts(cb) {
  if (window.jsts) return cb();
  if (jstsState) return; jstsState = 1;
  var sc = document.createElement('script'); sc.src = 'https://cdn.jsdelivr.net/npm/jsts@2.12.1/dist/jsts.min.js'; sc.onload = function () { jstsState = 0; cb(); }; sc.onerror = function () { jstsState = 0; };
  document.body.appendChild(sc);
}
function refineZones() {
  if (!map || map.getZoom() < 13.5) return;
  var b = map.getBounds(), todo = newsZones.filter(function (z) { return !zonePoly[z.id] && b.contains([z.lon, z.lat]); });
  if (!todo.length) return;
  needJsts(function () {
    var changed = false;
    todo.slice(0, 3).forEach(function (z) {
      try { var ring = roadPoly([z.lon, z.lat], z.r, map.getZoom() >= 14); if (ring) { zonePoly[z.id] = ring; changed = true; } } catch (e) {}
    });
    if (changed) {
      var keep = {}; newsZones.forEach(function (z) { if (zonePoly[z.id]) keep[z.id] = zonePoly[z.id]; }); zonePoly = keep;
      store.set('cwb.zpoly', zonePoly); renderZones();
    }
  });
}
function roadPoly(c, R, detailed) {
  var lon0 = c[0], lat0 = c[1], k = Math.cos(lat0 * Math.PI / 180) * 111320, kl = 110540, span = Math.max(3 * R, 1200);
  var BIG = { motorway: 1, trunk: 1, primary: 1, secondary: 1, tertiary: 1 }, sets = { L1: [], L2: [] };
  map.querySourceFeatures('om', { sourceLayer: 'transportation' }).forEach(function (f) {
    var cl = f.properties['class']; if (!(BIG[cl] || cl === 'minor') || f.properties.brunnel === 'tunnel') return;
    var g = f.geometry, arr = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
    arr.forEach(function (ln) {
      var loc = ln.map(function (p) { return [(p[0] - lon0) * k, (p[1] - lat0) * kl]; });
      if (loc.length < 2 || !loc.some(function (p) { return Math.abs(p[0]) < span && Math.abs(p[1]) < span; })) return;
      sets.L2.push(loc); if (BIG[cl]) sets.L1.push(loc);
    });
  });
  var GF = new jsts.geom.GeometryFactory(), rd = new jsts.io.GeoJSONReader(GF);
  var frame = rd.read({ type: 'Polygon', coordinates: [[[-span, -span], [span, -span], [span, span], [-span, span], [-span, -span]]] });
  var origin = GF.createPoint(new jsts.geom.Coordinate(0, 0)), C = origin.buffer(R, 16), CA = C.getArea(), best = null;
  (detailed ? (R < 260 ? ['L2'] : ['L1', 'L2']) : ['L1']).forEach(function (lvl) {
    if (sets[lvl].length < 3) return;
    var noded = rd.read({ type: 'MultiLineString', coordinates: sets[lvl] }).intersection(frame).union(frame.getBoundary());
    var pz = new jsts.operation.polygonize.Polygonizer(); pz.add(noded);
    var faces = pz.getPolygons().toArray().filter(function (f) { var a = f.getArea(); return a > 0 && a <= 2.5 * CA && (f.contains(origin) || f.intersection(C).getArea() / a >= 0.5); });
    if (!faces.length) return;
    var u = faces.reduce(function (a, b) { return a.union(b); }).buffer(1).buffer(-1);
    if (u.getGeometryType() === 'MultiPolygon') { var big = null; for (var i = 0; i < u.getNumGeometries(); i++) { var g2 = u.getGeometryN(i); if (!big || g2.getArea() > big.getArea()) big = g2; } u = big; }
    u = jsts.simplify.DouglasPeuckerSimplifier.simplify(GF.createPolygon(u.getExteriorRing().getCoordinates()), 1.5);
    var ratio = u.getArea() / CA, score = Math.abs(Math.log(ratio));
    if (ratio > 0.3 && ratio < 2.2 && (!best || score < best.s)) best = { s: score, u: u };
  });
  if (!best) return detailed ? hexagon(c, R) : null;
  return best.u.getCoordinates().map(function (p) { return [+(lon0 + p.x / k).toFixed(6), +(lat0 + p.y / kl).toFixed(6)]; });
}
function loadZones() {
  if (!API) return;
  fetch(API + '/zones').then(function (r) { return r.json(); }).then(function (j) {
    if (!j || !j.zones) return;
    var known = {}; newsZones.forEach(function (z) { known[z.id] = 1; });
    var fresh = j.zones.filter(function (z) { return !known[z.id] && me && dist(me, [z.lon, z.lat]) < 3000; });
    newsZones = j.zones; store.set('cwb.zones', newsZones); renderZones();
    if (fresh.length) toast('Ocorrência recente perto de você: ' + fresh[0].place);
  }).catch(function () {});
}
function ago(ts) { var m = Math.round((Date.now() - ts) / 60000); return m < 1 ? 'agora' : m < 60 ? 'há ' + m + ' min' : m < 1440 ? 'há ' + Math.round(m / 60) + ' h' : 'há ' + Math.round(m / 1440) + ' d'; }
function showZone(p) {
  if (p.zs != null) {
    var z = RISK[p.zs];
    return showCard({ variant: 'danger', title: z.n, lead: 'Área de risco conhecida: ' + z.n + '.', desc: z.d,
      items: [['alert', z.k], ['doc', 'Fonte: ' + z.s]].concat(me ? [['pin', 'Distância: ' + fmtDist(dist(me, z.c))]] : []),
      actions: [{ label: 'Iniciar trajeto', fn: function () { routeTo(z.c, z.n); } }] });
  }
  var n = null; newsZones.forEach(function (z) { if (z.id === p.zn) n = z; }); if (!n) return;
  var c = [n.lon, n.lat];
  showCard({ variant: 'danger', title: n.place, lead: 'Ocorrência recente em ' + n.place + (n.city ? ', ' + n.city : '') + '.', desc: n.title,
    items: [['alert', n.kind], ['clock', 'Notícia ' + ago(n.ts) + ' · alerta até ' + fmtDate(new Date(n.expires))], ['doc', 'Fonte: ' + (n.source || 'Notícias')]].concat(me ? [['pin', 'Distância: ' + fmtDist(dist(me, c))]] : []),
    actions: [{ label: 'Ler notícia', primary: true, fn: function () { var a = document.createElement('a'); a.href = n.url; a.target = '_blank'; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove(); } },
      { label: 'Iniciar trajeto', fn: function () { routeTo(c, n.place); } }] });
}

/* ---------- visitas ---------- */
function renderVisited() {
  if (!map || !map.getSource('visited')) return;
  map.getSource('visited').setData({ type: 'FeatureCollection', features: visited });
  $('vcount').textContent = visited.length === 1 ? '1 construção visitada' : visited.length + ' construções visitadas';
}
function isVisited(k) { for (var i = 0; i < visited.length; i++) if (visited[i].properties.k === k) return true; return false; }
function addVisit(g) {
  try { var cc = centroid(g); if (cc) expMarkBlock(cc); } catch (e) {}
  var k = keyOf(g); if (!k || isVisited(k)) return false;
  visited.push({ type: 'Feature', properties: { k: k }, geometry: rnd(g) });
  store.set('cwb.visited', visited); renderVisited(); return true;
}
function removeVisit(k) { visited = visited.filter(function (f) { return f.properties.k !== k; }); store.set('cwb.visited', visited); renderVisited(); }
function bldAt(lngLat) {
  var p = map.project(lngLat);
  return map.queryRenderedFeatures([[p.x - 3, p.y - 3], [p.x + 3, p.y + 3]], { layers: BLD() })[0];
}

/* ---------- camadas próprias ---------- */
function applyCats() {
  var keys = [];
  catsOn.forEach(function (k) { if (k === 'fun') Object.keys(L_FUN).forEach(function (g) { if (g !== 'tree') keys.push('fun-' + g); }); else keys.push(k); });
  if (map.getLayer('poi')) map.setFilter('poi', ['all', ['!=', POI_ICON, ''], ['in', POI_CAT, ['literal', keys]]]);
  if (map.getLayer('opoi')) map.setFilter('opoi', ['all', ['!=', OV_CAT, ''], ['in', OV_CAT, ['literal', keys]], ['>=', ['to-number', ['coalesce', ['get', 'confidence'], 1], 1], 0.3]]);
  if (map.getLayer('parks')) map.setLayoutProperty('parks', 'visibility', catsOn.indexOf('fun') > -1 ? 'visible' : 'none');
}
function renderParks() {
  map.getSource('parks').setData({ type: 'FeatureCollection', features: PARKS.map(function (p, i) { return { type: 'Feature', properties: { i: i, n: p.n, a: p.a }, geometry: { type: 'Point', coordinates: p.c } }; }) });
}
function showPark(i) {
  var p = PARKS[i];
  showCard({ sel: { c: p.c, pin: true }, icon: 'ic|8a4fd8|ffffff|tree|0', title: p.n, sub: 'Parque' + (p.a >= 10000 ? ' · ' + (p.a / 10000).toFixed(p.a >= 100000 ? 0 : 1).replace('.', ',') + ' ha' : ''), color: '#a98bf0', avBg: '#8a4fd8',
    rows: distRow(p.c), actions: [{ label: 'Iniciar trajeto', fn: function () { routeTo(p.c, p.n); } }, createHere(p.c, p.n)].concat(meetActs(p.c, p.n)) });
}
function renderTour() {
  map.getSource('tour').setData({ type: 'FeatureCollection', features: LANDMARKS.map(function (l, i) {
    return { type: 'Feature', properties: { i: i, n: l.n, icon: tourIcon(l) }, geometry: { type: 'Point', coordinates: l.c } };
  }) });
}
function renderTasks() {
  var open = tasks.filter(function (t) { return !t.done; });
  var rank = { main: 4, side: 3, act: 2, place: 1 };
  if (map && map.getSource('tasks')) {
    map.getSource('tasks').setData({ type: 'FeatureCollection', features: open.filter(function (t) { return t.type !== 'danger'; }).map(function (t) {
      return { type: 'Feature', properties: { id: t.id, icon: taskIcon(t), title: t.title, exp: isExpired(t) ? 1 : 0, sort: rank[t.type] || 5 }, geometry: { type: 'Point', coordinates: t.c } };
    }) });
  }
  renderQuick(open.filter(function (t) { return t.type === 'place'; }));
  var n = open.filter(function (t) { return t.type === 'main' || t.type === 'side' || t.type === 'act'; }).length;
  $('mcount').textContent = n; $('mcount').style.display = n ? 'inline-block' : 'none';
  if (panelOpen() && ptab === 'missoes') renderPanel();
}

/* ---------- atalhos dos lugares pessoais (canto superior direito) ---------- */
var quickPlaces = [];
function renderQuick(places) {
  var q = $('quick'); if (!q) return;
  if (places) quickPlaces = places;
  q.innerHTML = quickPlaces.map(function (t) {
    return '<button data-id="' + esc(t.id) + '" aria-label="Ir para ' + esc(t.title) + '" title="' + esc(t.title) + '"><img src="' + iconURL(taskIcon(t)) + '" alt=""><span>' + esc(t.title) + '</span></button>';
  }).join('') + favs.map(function (f) {
    return '<button data-fav="' + esc(f.k) + '" aria-label="Ir para ' + esc(f.n) + '" title="' + esc(f.n) + '"><img src="' + iconURL(favIcon(f.icon)) + '" alt=""><span>' + esc(f.n) + '</span></button>';
  }).join('');
  q.style.display = quickPlaces.length || favs.length ? 'flex' : 'none';
}

/* ---------- painéis ---------- */
var openSheet = null;
function show(id) {
  if (id !== 'card') clearSel();
  if (picking() && id) cancelPickQuiet();
  ['card', 'list', 'form', 'leg', 'grp'].forEach(function (k) { if (k !== id && $(k).parentNode.id !== 'pbody') $(k).style.display = 'none'; });
  if (id && window.innerWidth < 760 && panelOpen()) closePanel();
  if (id) $(id).style.display = 'block';
  openSheet = id;

  lift();
}
function lift() {
  var small = window.innerWidth < 760, el = openSheet && $(openSheet);
  var h = (el && small && openSheet !== 'leg' && openSheet !== 'grp') ? el.offsetHeight + 12 : 0;
  var hide = h > window.innerHeight - 330;
  $('side').style.visibility = hide ? 'hidden' : ''; $('pills').style.visibility = hide ? 'hidden' : '';
  $('side').style.bottom = 'calc(var(--sb) + ' + (24 + (hide ? 0 : h)) + 'px)';
  $('pills').style.bottom = 'calc(var(--sb) + ' + (24 + (hide ? 0 : h)) + 'px)';
}

/* ---------- cartão ---------- */
var cardCtx = null;
var DZI = {
  alert: '<path d="M12 3 22 20H2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M12 9.5v5M12 16.6v.4" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  clock: '<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7.5V12l3 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  doc: '<path d="M6 3h8l4 4v14H6z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9 12h6M9 16h6" stroke="currentColor" stroke-width="2"/>',
  pin: '<path d="M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11z" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="10" r="2.3" fill="currentColor"/>'
};
var XSVG = '<svg width="16" height="16" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>';
var GPSSVG = '<svg width="30" height="30" viewBox="0 0 30 30"><circle cx="15" cy="15" r="12.5" fill="#2b3245" stroke="#d9dee8" stroke-width="1.6"/><path d="M15 8.6 20.4 20 15 17.4 9.6 20z" fill="#fff"/></svg>';
function showCard(o) {
  cardCtx = o; o.color = o.color || o.subColor;
  var acts = (o.actions || []).slice(), gps = null;
  if (o.variant !== 'danger') acts.forEach(function (a) { if (a.label === 'Iniciar trajeto' && !gps) gps = a; });
  var actHtml = acts.map(function (a, i) { return '<button data-a="' + (o.actions.indexOf(a)) + '" class="btn' + (a.primary ? ' p' : '') + (a.danger ? ' d' : '') + '">' + esc(a.label) + '</button>'; }).join('');
  var html;
  if (o.variant === 'danger') {
    html = '<button class="x cx" aria-label="Fechar">' + XSVG + '</button><p class="dzt">' + esc(o.lead) + '</p>' +
      (o.items || []).map(function (it) { return '<div class="dzr"><svg width="20" height="20" viewBox="0 0 24 24">' + DZI[it[0]] + '</svg><span>' + esc(it[1]) + '</span></div>'; }).join('') +
      (o.desc ? '<p class="dzd">' + esc(o.desc) + '</p>' : '') + (actHtml ? '<div class="acts">' + actHtml + '</div>' : '');
  } else {
    var av = o.photo ? '<img class="ph" src="' + esc(o.photo) + '" alt="">' : o.icon ? '<img src="' + iconURL(o.icon) + '" alt="">' : '';
    var rows = (o.rows || []).map(function (r) { return '<div class="row"><span>' + esc(r[0]) + '</span><span class="' + (r[2] || '') + '">' + esc(r[1]) + '</span></div>'; }).join('');
    html = '<div class="mh"><span class="av" style="background:' + esc(o.avBg || o.color || '#3a4257') + '">' + av + '</span><h2 class="h">' + esc(o.title) + '</h2>' +
      (gps ? '<button class="gps" aria-label="Traçar rota" title="Traçar rota">' + GPSSVG + '</button>' : '') +
      '<button class="x cx" aria-label="Fechar">' + XSVG + '</button></div>' +
      (o.sub ? '<div class="ms" style="color:' + esc(o.color || '#a9b3c4') + '">' + esc(o.sub) + '</div>' : '') +
      (o.desc ? '<p class="md">' + esc(o.desc) + '</p>' : '') + (rows ? '<div class="rows">' + rows + '</div>' : '') + (actHtml ? '<div class="acts">' + actHtml + '</div>' : '');
  }
  var el = $('card'); el.className = 'pane sheet side ' + (o.variant === 'danger' ? 'danger' : 'mission');
  el.style.setProperty('--mc', o.color || '#e8458f'); el.innerHTML = html;
  show('card');
  if (o.sel) setSel(o.sel.c, o.sel.pin); else clearSel();
  el.querySelector('.cx').onclick = hideCard;
  var gb = el.querySelector('.gps'); if (gb) gb.onclick = function () { gps.fn(gb); };
  [].forEach.call(el.querySelectorAll('[data-a]'), function (b) { b.onclick = function () { o.actions[+b.dataset.a].fn(b); }; });
}
function hideCard() { if (openSheet === 'card') show(null); cardCtx = null; }
function distRow(ll) { return me ? [['Distância', fmtDist(dist(me, ll))]] : []; }
function createHere(c, title) { return { label: 'Criar tarefa aqui', fn: function () { openForm(null, { c: c, addr: title || '' }); } }; }

var CAT_NAME = { bakery: 'Padaria', icecream: 'Sorveteria', pizza: 'Pizzaria', hair: 'Barbearia ou salão', carrepair: 'Oficina mecânica', carwash: 'Lava-rápido', atm: 'Caixa eletrônico', post: 'Correios', lottery: 'Lotérica', school: 'Escola', worship: 'Igreja ou templo', police: 'Delegacia', ev: 'Recarga de carro elétrico', mall: 'Shopping', pet: 'Pet shop', bus: 'Ponto de ônibus', pharmacy: 'Farmácia', fuel: 'Posto de combustível', hospital: 'Hospital ou clínica', gym: 'Academia', bar: 'Bar', hotel: 'Hospedagem', parking: 'Estacionamento',
  cloth: 'Loja de roupas', shop: 'Loja', market: 'Mercado', cafe: 'Cafeteria', bank: 'Banco', food: 'Restaurante', burger: 'Fast food',
  'fun-tree': 'Parque', 'fun-paw': 'Zoológico', 'fun-film': 'Cinema e teatro', 'fun-pin': 'Boliche', 'fun-fish': 'Pesca', 'fun-ball': 'Lazer e esporte' };
var SUB = { hairdresser: 'Cabeleireiro', beauty: 'Salão de beleza', barber: 'Barbearia', car_repair: 'Oficina mecânica', tyres: 'Borracharia', car_parts: 'Autopeças', car_wash: 'Lava-rápido', post_office: 'Correios', lottery: 'Lotérica', school: 'Escola', college: 'Faculdade', university: 'Universidade', kindergarten: 'Educação infantil', place_of_worship: 'Igreja ou templo', police: 'Polícia', charging_station: 'Recarga de carro elétrico', atm: 'Caixa eletrônico', ice_cream: 'Sorveteria', bus_stop: 'Ponto de ônibus', bus_station: 'Terminal de ônibus', veterinary: 'Veterinário', clinic: 'Clínica', hospital: 'Hospital', pub: 'Pub', nightclub: 'Balada', motel: 'Motel', hostel: 'Hostel', guest_house: 'Pousada', hotel: 'Hotel', fuel: 'Posto de combustível', pharmacy: 'Farmácia', chemist: 'Drogaria', fitness_centre: 'Academia', parking: 'Estacionamento',
  supermarket: 'Supermercado', convenience: 'Conveniência', greengrocer: 'Hortifrúti', butcher: 'Açougue', bakery: 'Padaria', cafe: 'Cafeteria',
  restaurant: 'Restaurante', fast_food: 'Fast food', bank: 'Banco', clothes: 'Roupas', shoes: 'Calçados', boutique: 'Boutique', jewelry: 'Joalheria', mall: 'Shopping',
  books: 'Livraria', gift: 'Presentes', furniture: 'Móveis', mobile_phone: 'Celulares', electronics: 'Eletrônicos', hardware: 'Ferragens',
  sports: 'Esportes', toys: 'Brinquedos', cosmetics: 'Cosméticos', optician: 'Ótica', florist: 'Floricultura', pet: 'Pet shop',
  department_store: 'Loja de departamentos', deli: 'Empório', wholesale: 'Atacado', park: 'Parque', garden: 'Jardim', zoo: 'Zoológico',
  cinema: 'Cinema', theatre: 'Teatro', bowling_alley: 'Boliche', fishing: 'Pesqueiro', sports_centre: 'Centro esportivo', stadium: 'Estádio',
  swimming_pool: 'Piscina', playground: 'Parquinho', billiards: 'Sinuca', amusement_arcade: 'Fliperama', golf: 'Golfe', miniature_golf: 'Minigolfe' };

function catTint(cat) {
  if (cat === 'cloth' || cat === 'hair') return ['#ee4f9b', '#ee4f9b'];
  if (String(cat).indexOf('fun') === 0) return ['#a98bf0', '#8a4fd8'];
  if (cat === 'police') return ['#7ea6f2', '#2f6fd6'];
  if (cat === 'ev') return ['#5fd3a0', '#1f9d6b'];
  return ['#cfd6e2', '#e9edf3'];
}
function showPoi(f) {
  var p = f.properties, cat = poiCat(p), ll = f.geometry.coordinates;
  var name = p['name:pt'] || p.name || CAT_NAME[cat];
  var k = name + '@' + ll[0].toFixed(5) + ',' + ll[1].toFixed(5);
  var v = !!poiVisited[k];
  showCard({ sel: { c: ll, pin: true },
    icon: POI_ICONS[cat], title: name, sub: SUB[p.subclass] || CAT_NAME[cat],
    color: catTint(cat)[0], avBg: catTint(cat)[1],
    rows: distRow(ll).concat([['Situação', v ? 'Visitado' : 'Não visitado', v ? 'okc' : '']]).concat(isFav(favKey(name, ll)) ? [['Favorito', 'Sim', 'okc']] : []),
    actions: [
      { label: 'Iniciar trajeto', primary: true, fn: function () { routeTo(ll, name); } },
      { label: v ? 'Desmarcar visita' : 'Marcar como visitado', fn: function () {
        if (v) delete poiVisited[k]; else { poiVisited[k] = Date.now(); var b = bldAt(ll); if (b) addVisit(b.geometry); }
        store.set('cwb.poivisit', poiVisited); showPoi(f);
      } },
      favAction(name, ll, cat, POI_ICONS[cat], function () { showPoi(f); }),
      createHere(ll, name)
    ].concat(meetActs(ll, name))
  });
}
function showTour(i) {
  var l = LANDMARKS[i];
  var got = isCol(l);
  showCard({ sel: { c: l.c, pin: true }, icon: tourIcon(l), title: l.n, sub: 'Ponto turístico', color: '#f2c230', avBg: got ? '#f2c230' : '#6b7385', desc: l.d,
    rows: distRow(l.c).concat([['Situação', got ? 'Descoberto ' + fmtDay(collected[l.n]) : 'Ainda não descoberto', got ? 'okc' : ''], ['Coleção', colCount() + ' de ' + LANDMARKS.length]]),
    actions: [{ label: 'Iniciar trajeto', primary: true, fn: function () { routeTo(l.c, l.n); } },
      { label: got ? 'Desmarcar descoberta' : 'Já estive aqui', fn: function () { if (got) { delete collected[l.n]; store.set('cwb.collected', collected); renderTour(); } else collect(i, false); showTour(i); } },
      createHere(l.c, l.n)].concat(meetActs(l.c, l.n)) });
}
function showBld(f, ll) {
  var k = f.properties.k || keyOf(f.geometry), v = isVisited(k), c = [ll.lng, ll.lat];
  showCard({ sel: { c: c, pin: false },
    title: 'Construção', sub: v ? 'Você já esteve aqui' : 'Ainda não visitada', icon: 'ic|' + (v ? '7385af' : 'a9b9d6') + '|ffffff|house|0', color: v ? '#8fa2d0' : '#a9b9d6', avBg: v ? '#7385af' : '#a9b9d6',
    rows: distRow(c).concat([['Situação', v ? 'Visitada' : 'Não visitada', v ? 'okc' : '']]),
    actions: [
      { label: v ? 'Desmarcar visita' : 'Marcar como visitada', primary: !v, fn: function () {
        if (v) removeVisit(k); else addVisit(f.geometry);
        showBld({ properties: { k: k }, geometry: f.geometry }, ll);
      } },
      { label: 'Iniciar trajeto', fn: function () { routeTo(c, 'Construção'); } },
      createHere(c)
    ]
  });
}
/* anel de seleção (mesmo desenho do cursor do jogador: circunferência com 4 aberturas) */
var selMarker = null, selPin = false, selKeep = false;
function ringSVG(d) {
  var r = d / 2 - 3, c = 2 * Math.PI * r, seg = c / 4;
  return '<svg width="' + d + '" height="' + d + '" viewBox="0 0 ' + d + ' ' + d + '"><circle cx="' + d / 2 + '" cy="' + d / 2 + '" r="' + r + '" fill="none" stroke="#fff" stroke-width="3.2" stroke-dasharray="' + (seg * 0.76).toFixed(2) + ' ' + (seg * 0.24).toFixed(2) + '" transform="rotate(-72 ' + d / 2 + ' ' + d / 2 + ')"/></svg>';
}
function pinScale() { var z = map.getZoom(); return Math.max(0.72, Math.min(1.08, 0.72 + (z - 14) * 0.1)); }
function selFit() {
  if (!selMarker) return;
  var el = selMarker.getElement(), s = selPin ? pinScale() : 1, d = Math.round((selPin ? 62 : 50) * s);
  if (el._d !== d) { el._d = d; el.style.width = el.style.height = d + 'px'; el.querySelector('.rg').innerHTML = ringSVG(d); }
  selMarker.setOffset(selPin ? [0, -Math.round(25 * s)] : [0, 0]);
}
function setSel(c, pin, keep) {
  if (!selMarker) {
    var el = document.createElement('div'); el.className = 'sel'; el.innerHTML = '<span class="rg"></span><i></i>';
    selMarker = new maplibregl.Marker({ element: el, anchor: 'center' });
    map.on('zoom', selFit);
  }
  selPin = !!pin; selKeep = !!keep;
  selMarker.getElement().classList.toggle('dot', !pin);
  selMarker.getElement()._d = 0; selMarker.setLngLat(c).addTo(map); selFit();
}
function clearSel(force) { if (selMarker && (force || !selKeep)) { selMarker.remove(); selKeep = false; } }
function setWaypoint(ll, title, sub) {
  var c = Array.isArray(ll) ? ll : [ll.lng, ll.lat];
  showCard({ sel: { c: c, pin: false },
    icon: 'ic|e8458f|ffffff|star|0', color: '#e8458f', avBg: '#e8458f',
    title: title || 'Ponto marcado', sub: sub || (c[1].toFixed(5).replace('.', ',') + '  ' + c[0].toFixed(5).replace('.', ',')),
    rows: distRow(c),
    actions: [
      { label: 'Iniciar trajeto', primary: true, fn: function () { routeTo(c, title || 'Ponto marcado'); } },
      { label: 'Criar tarefa aqui', primary: true, fn: function () { openForm(null, { c: c, addr: title ? title + (sub ? ', ' + sub : '') : '' }); } },
      { label: 'Remover ponto', fn: function () { hideCard(); } }
    ].concat(meetActs(c, title || 'Ponto marcado'))
  });
}
function findTask(id) { for (var i = 0; i < tasks.length; i++) if (tasks[i].id === id) return tasks[i]; return null; }
function showTask(id) {
  var t = findTask(id); if (!t) return;
  var T = TYPES[t.type], rows = [];
  if (t.type === 'danger') {
    rows.push(['Tamanho', fmtDist(t.radius || 500)]);
    rows.push(['Alerta', t.done ? 'Encerrado' : t.until ? 'até ' + fmtDate(new Date(t.until)) : 'Sem prazo', t.done ? '' : 'bad']);
    if (t.who) rows.push(['Informado por', t.who]);
  } else {
    if (t.who) rows.push([t.type === 'place' ? 'Pessoa' : 'Quem faz', t.who]);
    if (t.shared && t.author && memberName(t.author)) rows.push(['Criada por', t.author === myId() ? 'Você' : memberName(t.author)]);
    var d = parseDue(t.due);
    if (T.due && d) rows.push(['Prazo', fmtDate(d)], ['Tempo', left(d - new Date()), d < new Date() ? 'bad' : '']);
    if (t.type !== 'place') rows.push(['Situação', t.done ? 'Concluída' : 'Pendente', t.done ? 'okc' : '']);
  }
  if (t.addr) rows.push(['Local', t.addr]);
  rows = distRow(t.c).concat(rows);
  var acts = [{ label: 'Iniciar trajeto', primary: !t.done && t.type !== 'danger', fn: function () { routeTo(t.c, t.title); } }];
  if (t.type !== 'place') acts.push({ label: t.type === 'danger' ? (t.done ? 'Reativar alerta' : 'Encerrar alerta') : (t.done ? 'Reabrir' : 'Concluir'), fn: function () {
    t.done = !t.done; t.doneAt = t.done ? Date.now() : null; t.updated = Date.now(); pushTask(t);
    if (!t.done && t.type === 'danger' && t.until && t.until < Date.now()) t.until = Date.now() + 24 * 3600e3;
    saveTasks(); renderTasks(); showTask(t.id);
    if (t.done && t.type !== 'danger') { hideCard(); banner('Missão cumprida', t.title, TYPES[t.type] ? TYPES[t.type].label : ''); }
    else if (t.done) toast('Alerta encerrado');
  } });
  acts.push({ label: 'Editar', fn: function () { openForm(t); } });
  var TC = { main: ['#ee4f9b', '#ee4f9b'], side: ['#ee4f9b', '#141518'], act: ['#a98bf0', '#8a4fd8'], place: ['#2bbfae', '#2bbfae'] }[t.type] || ['#e8458f', '#e8458f'];
  var ph = taskPhoto(t);
  showCard({ sel: t.c ? { c: t.c, pin: true } : null, icon: taskIcon(t), photo: ph, title: t.title, sub: T.label + (t.who ? ' · ' + t.who : ''), color: TC[0], avBg: TC[1],
    desc: t.desc || defaultDesc(t), rows: rows, actions: acts });
}

function memberPhoto(id) {
  if (id === myId() || (!inGroup() && id === 'me')) return myPhoto || null;
  var p = null; ((G && G.group && G.group.members) || []).forEach(function (m) { if (m.id === id) p = m.photo; }); return p || null;
}
function taskPhoto(t) {
  if (!inGroup()) return t.type !== 'place' && myPhoto && (!t.who || t.who.toLowerCase() === 'eu') ? myPhoto : null;
  var a = (t.assignees || []).filter(function (x) { return x !== 'all'; });
  return a.length ? memberPhoto(a[0]) : null;
}
function defaultDesc(t) {
  var d = parseDue(t.due), parts = [];
  if (t.type === 'place') return t.addr ? 'Fica em ' + t.addr + '.' : '';
  parts.push((t.who ? t.who + ' precisa ' : 'É preciso ') + 'ir até ' + (t.addr || 'o local marcado') + '.');
  if (d && !t.done) parts.push('Prazo até ' + fmtDate(d) + '.');
  return parts.join(' ');
}

/* ---------- lista de missões ---------- */
var listTab = 'open';
function renderList() {
  var arr = tasks.filter(function (t) { return listTab === 'open' ? !t.done : t.done; });
  var rowOf = function (t) {
    var d = parseDue(t.due), sub = [TYPES[t.type].label];
    if (t.who) sub.push(t.who);
    if (t.type === 'danger') sub.push(t.until && !t.done ? 'até ' + fmtDate(new Date(t.until)) : t.done ? 'encerrado' : 'sem prazo');
    else if (d && !t.done) sub.push(left(d - new Date()));
    else if (t.done && t.doneAt) sub.push('concluída em ' + fmtDate(new Date(t.doneAt)));
    return '<button class="tk" data-id="' + esc(t.id) + '"><img src="' + iconURL(taskIcon(t)) + '" alt=""><span><b>' + esc(t.title) + '</b><small>' + esc(sub.join(' · ')) + '</small></span></button>';
  };
  var html = '';
  if (listTab === 'open') {
    var groups = [['Para mim', 'mine'], ['Missões principais', ['main']], ['Missões secundárias', ['side']], ['Atividades', ['act']], ['Lugares pessoais', ['place']]];
    var mineIds = {};
    if (inGroup()) arr.forEach(function (t) { if (t.type !== 'place' && isMine(t)) mineIds[t.id] = 1; });
    groups.forEach(function (g) {
      var items = arr.filter(function (t) { return g[1] === 'mine' ? mineIds[t.id] : (g[1].indexOf(t.type) > -1 && !mineIds[t.id]); }).sort(function (a, b) {
        var da = parseDue(a.due), db = parseDue(b.due); return (da ? da.getTime() : 9e15) - (db ? db.getTime() : 9e15);
      });
      if (items.length) html += '<div class="grp h">' + g[0] + '</div>' + items.map(rowOf).join('');
    });
  } else html = arr.sort(function (a, b) { return (b.doneAt || 0) - (a.doneAt || 0); }).map(rowOf).join('');
  $('listbody').innerHTML = html || '<div class="empty">' + (listTab === 'open' ? 'Nenhuma tarefa ativa. Toque em "Nova tarefa" ou no botão + para criar.' : 'Nada concluído ainda.') + '</div>';
}

/* ---------- formulário de tarefa ---------- */
var F = null;
function people() {
  var s = {}; tasks.forEach(function (t) { if (t.who) s[t.who.trim()] = 1; });
  return Object.keys(s).sort();
}
function openForm(t, pre) {
  if (inGroup()) sync();
  F = t ? JSON.parse(JSON.stringify(t)) : { id: null, type: 'main', title: '', desc: '', who: '', letter: '', glyph: null, c: null, addr: '', due: null, shared: inGroup(), assignees: inGroup() ? [myId()] : [] };
  if (pre) { F.c = pre.c; F.addr = pre.addr || ''; if (pre.assign) F.assignees = pre.assign.slice(); }
  if (!F.assignees) F.assignees = inGroup() ? [myId()] : [];
  $('fshare').checked = !!F.shared;
  if (!F.c && me) F.c = me.slice();
  if (!F.c && map) { var m = map.getCenter(); F.c = [m.lng, m.lat]; F.addr = ''; }
  if (F.c && !F.addr) reverse(F.c);
  $('ftitle').textContent = t ? 'Editar tarefa' : 'Nova tarefa';
  $('fname').value = F.title; $('fdesc').value = F.desc || ''; $('fwho').value = F.who || ''; $('fletter').value = F.letter || '';
  var d = parseDue(F.due);
  $('fhasdue').checked = !!d;
  if (!d) { d = new Date(); d.setDate(d.getDate() + 1); d.setHours(18, 0, 0, 0); }
  $('fdate').value = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); $('ftime').value = pad(d.getHours()) + ':' + pad(d.getMinutes());
  $('fradius').value = String(F.radius || 500);
  $('fdur').value = t && t.type === 'danger' ? (t.until ? String(Math.max(1, Math.round((t.until - Date.now()) / 3600e3))) : '0') : '24';
  if (!$('fdur').value) $('fdur').value = '24';
  $('fdel').style.display = t ? '' : 'none';
  $('people').innerHTML = people().map(function (p) { return '<option value="' + esc(p) + '">'; }).join('');
  $('fnameerr').style.display = $('flocerr').style.display = 'none';
  drawForm(); show('form');
  setTimeout(function () { if (!t) $('fname').focus({ preventScroll: true }); }, 50);
}
function drawForm() {
  var T = TYPES[F.type];
  $('ftypes').innerHTML = TYPE_ORDER.map(function (k) {
    var demo = taskIcon({ type: k, title: TYPES[k].label, letter: k === 'main' ? 'P' : k === 'side' ? 'S' : '', glyph: null });
    return '<button type="button" data-t="' + k + '" aria-pressed="' + (F.type === k) + '"><img src="' + iconURL(demo) + '" alt="">' + TYPES[k].label + '</button>';
  }).join('');
  $('fglyphwrap').style.display = T.glyphs ? '' : 'none';
  if (T.glyphs) {
    if (T.glyphs.indexOf(F.glyph) < 0) F.glyph = T.glyphs[0];
    $('fglyphs').innerHTML = T.glyphs.map(function (g) {
      return '<button type="button" data-g="' + g + '" aria-pressed="' + (F.glyph === g) + '" aria-label="' + g + '"><img src="' + iconURL('ic|' + T.bg + '|' + T.fg + '|' + g + '|0') + '" alt=""></button>';
    }).join('');
  }
  $('fletterwrap').style.display = T.letter ? '' : 'none';
  $('fwhowrap').querySelector('.two').style.gridTemplateColumns = T.letter ? '' : 'minmax(0,1fr)';
  $('fwholbl').textContent = F.type === 'place' ? 'Pessoa (opcional)' : 'Quem deve fazer';
  var grp = inGroup();
  $('fforwrap').style.display = grp && F.type !== 'place' ? '' : 'none';
  $('fsharewrap').style.display = grp ? '' : 'none';
  $('fwho').parentNode.style.display = grp && F.type !== 'place' ? 'none' : '';
  if (grp) {
    var ms = G.group.members, all = F.assignees.indexOf('all') > -1;
    $('ffor').innerHTML = ms.map(function (m) {
      return '<button type="button" data-m="' + esc(m.id) + '" aria-pressed="' + (!all && F.assignees.indexOf(m.id) > -1) + '"><i style="background:' + esc(m.color) + '"></i>' + esc(m.id === myId() ? 'Eu' : m.name) + '</button>';
    }).join('') + '<button type="button" data-m="all" aria-pressed="' + all + '"><i style="background:#fff"></i>Todos</button>';
  }
  $('fduewrap').style.display = T.due ? '' : 'none';
  $('fduefields').style.display = $('fhasdue').checked ? '' : 'none';
  $('fdangerwrap').style.display = F.type === 'danger' ? '' : 'none';
  $('fname').placeholder = { main: 'Ex.: Entregar documentos no cartório', side: 'Ex.: Passar no mercado', act: 'Ex.: Pescar no pesqueiro', place: 'Ex.: Minha casa', danger: 'Ex.: Assaltos frequentes à noite' }[F.type];
  drawLoc();
}
function drawLoc() {
  $('floc').innerHTML = F.c ? esc(F.addr || 'Local escolhido') + '<small>' + F.c[1].toFixed(5).replace('.', ',') + '  ' + F.c[0].toFixed(5).replace('.', ',') + '</small>' : 'Nenhum local escolhido';
}
var revSeq = 0;
function reverse(c) {
  var id = ++revSeq;
  fetch('https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&accept-language=pt-BR&lat=' + c[1] + '&lon=' + c[0])
    .then(function (r) { return r.json(); }).then(function (j) {
      if (id !== revSeq || !F) return;
      var a = j.address || {}, parts = [];
      if (j.name) parts.push(j.name);
      if (a.road) parts.push(a.road + (a.house_number ? ', ' + a.house_number : ''));
      var bairro = a.suburb || a.neighbourhood || a.quarter; if (bairro) parts.push(bairro);
      parts = parts.filter(function (x, i) { return parts.indexOf(x) === i && !parts.some(function (y, k) { return k !== i && y.length > x.length && y.indexOf(x) === 0; }); });
      F.addr = parts.slice(0, 3).join(' · '); if (openSheet === 'form') drawLoc();
    }).catch(function () {});
}
function readForm() {
  F.title = $('fname').value.trim(); F.desc = $('fdesc').value.trim(); F.who = $('fwho').value.trim();
  F.letter = $('fletter').value.trim().toUpperCase();
  F.shared = inGroup() && $('fshare').checked;
  if (inGroup() && F.type !== 'place') {
    F.who = F.assignees.indexOf('all') > -1 ? 'Todos' : F.assignees.map(function (id) { return memberName(id) || ''; }).filter(Boolean).join(', ');
  }
  F.due = (TYPES[F.type].due && $('fhasdue').checked && $('fdate').value) ? $('fdate').value + 'T' + ($('ftime').value || '23:59') : null;
  F.radius = +$('fradius').value;
}
function saveForm(e) {
  e.preventDefault(); readForm();
  var ok = true;
  $('fnameerr').style.display = F.title ? 'none' : 'block'; if (!F.title) ok = false;
  $('flocerr').style.display = F.c ? 'none' : 'block'; if (!F.c) ok = false;
  if (!ok) return;
  var t = F.id ? findTask(F.id) : null;
  var rec = { id: F.id || uid(), type: F.type, title: F.title, desc: F.desc, who: F.who, letter: F.letter, glyph: TYPES[F.type].glyphs ? F.glyph : null,
    c: [+F.c[0].toFixed(6), +F.c[1].toFixed(6)], addr: F.addr, due: F.due, created: t ? t.created : Date.now(), done: t ? t.done : false, doneAt: t ? t.doneAt : null,
    shared: !!F.shared, assignees: F.type !== 'place' ? (F.assignees || []) : [], author: t && t.author ? t.author : myId(), updated: Date.now() };
  if (F.type === 'danger') { var h = +$('fdur').value; rec.radius = F.radius; rec.until = h ? Date.now() + h * 3600e3 : null; rec.due = null; if (rec.until) rec.done = false; }
  if (t) tasks[tasks.indexOf(t)] = rec; else tasks.push(rec);
  saveTasks(); renderTasks(); F = null;
  if (rec.shared) pushTask(rec); else if (t && t.shared) pushDelete(t);
  map.easeTo({ center: rec.c, zoom: Math.max(map.getZoom(), 15) });
  showTask(rec.id); toast(t ? 'Tarefa atualizada' : 'Tarefa criada');
}
var delArmed = false, delT;
function delTask() {
  if (!delArmed) { delArmed = true; $('fdel').textContent = 'Toque de novo para excluir'; delT = setTimeout(function () { delArmed = false; $('fdel').textContent = 'Excluir'; }, 3500); return; }
  clearTimeout(delT); delArmed = false; $('fdel').textContent = 'Excluir';
  var gone = findTask(F.id); if (gone) pushDelete(gone);
  tasks = tasks.filter(function (t) { return t.id !== F.id; }); saveTasks(); renderTasks(); F = null; show(null); toast('Tarefa excluída');
}
/* escolher local arrastando o mapa */
function startPick() {
  readForm(); show(null); $('res').style.display = 'none';
  document.documentElement.classList.add('picking');
  if (F.c) map.jumpTo({ center: F.c, zoom: Math.max(map.getZoom(), 15.5) });
  $('pickcross').style.display = 'block'; $('pickbar').style.display = 'block'; $('pills').style.display = 'none';
}
function cancelPickQuiet() {
  document.documentElement.classList.remove('picking');
  $('pickcross').style.display = 'none'; $('pickbar').style.display = 'none'; $('pills').style.display = '';
}
function endPick(okp) {
  cancelPickQuiet();
  if (okp) { var m = map.getCenter(); F.c = [m.lng, m.lat]; F.addr = ''; reverse(F.c); }
  show('form'); drawForm();
}
function picking() { return $('pickbar').style.display === 'block'; }

/* ---------- legenda ---------- */
function renderLegend() {
  var row = function (icon, t, s) { return '<div class="it"><img src="' + iconURL(icon) + '" alt=""><span class="t">' + esc(t) + (s ? '<small>' + esc(s) + '</small>' : '') + '</span></div>'; };
  var html = '<h3 class="h">Visual do mapa</h3><div class="thm">' + [['auto', 'Automático'], ['dia', 'Dia'], ['noite', 'Noite']].map(function (o) {
      return '<button data-theme="' + o[0] + '" aria-pressed="' + (themeMode === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</div>' +
    '<div class="info">No automático, o mapa escurece do pôr ao nascer do sol.</div>' +
    '<h3 class="h">Missões e tarefas</h3>' +
    row('ic|ee4f9b|111111|L:A|0', 'Missão principal', 'Precisa ser cumprida. A letra é a inicial de quem faz.') +
    row('ic|141518|ee4f9b|L:B|0', 'Missão secundária', 'Opcional.') +
    row('ic|8a4fd8|ffffff|fish|0', 'Atividade e lazer', 'Tarefas curtas, parques, zoológico, pesca, boliche, sinuca.') +
    row('ic|ee4f9b|111111|L:A|1', 'Com prazo', 'A ampulheta indica dia e horário limite.') +
    '<h3 class="h">Lugares</h3>' +
    row('ic|2bbfae|ffffff|home|0', 'Lugares pessoais', 'Casa, namorada, carro, amigos, trabalho.') +
    row('ic|f2c230|1c2433|greenhouse|0', 'Pontos turísticos', 'Cada um com o próprio símbolo.') +
    '<div class="info">Mostrar no mapa:</div>' +
    FILTERS.map(function (f) {
      return '<button class="it" data-c="' + f.k + '" aria-pressed="' + (catsOn.indexOf(f.k) > -1) + '"><img src="' + iconURL(f.i) + '" alt=""><span class="t">' + esc(f.n) + '</span><span class="ck"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.5"><path d="M5 12.5l4.5 4.5L19 7"/></svg></span></button>';
    }).join('') +
    '<h3 class="h">Zonas</h3>' +
    '<div class="it"><span class="sw" style="background:radial-gradient(circle,#e0313b 30%,rgba(224,49,59,.15) 75%)"></span><span class="t">Ocorrência recente<small>Crimes e suspeitas noticiados; o app busca notícias a cada 5 minutos.</small></span></div>' +
    '<div class="it"><span class="sw" style="background:radial-gradient(circle,rgba(224,49,59,.6) 30%,rgba(224,49,59,.08) 75%)"></span><span class="t">Área de risco conhecida<small>Locais com furtos frequentes ou atuação do tráfico, segundo dados oficiais e imprensa.</small></span></div>' +
    '<div class="it"><span class="mb" style="background:#2bbfae;width:26px;height:26px;font-size:14px">A</span><span class="t">Pessoas do seu grupo<small>Posição em tempo real enquanto o app está aberto.</small></span></div>' +
    '<div class="it"><span class="sw" style="background:linear-gradient(90deg,#1a2232,#c3c8d0)"></span><span class="t">Fora da região do mapa</span></div>' +
    '<h3 class="h">Construções</h3>' +
    '<div class="it"><span class="sw" style="background:#a9b9d6"></span><span class="sw" style="background:#7385af"></span><span class="t">Não visitada / já visitada</span></div>';
  $('legbody').innerHTML = accountHTML() + html;
  var lo = $('logout'); if (lo) lo.onclick = function () { lo.disabled = true; lo.textContent = 'Saindo…'; logout(); };
}

/* ---------- rota ---------- */
var routeDest = null;
function routeTo(dest, label, from, reroute) {
  var org = from || me;
  if (!org) { toast('Ative sua localização para traçar a rota'); routeDest = { c: dest, l: label }; startLocate(false); return; }
  routeDest = null;
  if (!reroute) { $('rinfo').textContent = 'Calculando…'; $('rbar').style.display = 'flex'; }
  var avoid = !!(reroute && NAV && NAV.avoid);
  (avoid ? safestRoute(org, dest).then(function (b) { return b.rt; }) : osrm([org, dest]).then(function (rs) { return rs[0]; }))
    .then(function (rt) {
      if (!rt) throw new Error('sem rota');
      map.getSource('route').setData({ type: 'Feature', properties: {}, geometry: rt.geometry });
      $('rinfo').textContent = (label ? label + ' · ' : '') + fmtDist(rt.distance) + ' · ' + fmtTime(rt.duration);
      activeRoute = { label: label, dist: rt.distance, time: rt.duration }; if (panelOpen() && ptab === 'rota') renderPanel();
      if (!reroute) setSel(dest, !!(cardCtx && cardCtx.sel && cardCtx.sel.pin && cardCtx.sel.c[0] === dest[0] && cardCtx.sel.c[1] === dest[1]), true);
      startNav(rt, dest, label, !from && !!me);
      NAV.avoid = avoid; NAV.hits = routeZones(rt.geometry.coordinates);
      if (!reroute) { say('Trajeto iniciado' + (label ? ' até ' + label : '') + (NAV.hits.length ? '. Atenção: o trajeto passa por zona de perigo' : '')); zoneWarn(NAV.hits); }
    })
    .catch(function () { $('rbar').style.display = 'none'; if (!reroute) toast('Não foi possível calcular a rota agora'); });
}
var activeRoute = null;
function clearRoute() { if (NAV) { var n = NAV; NAV = null; document.documentElement.classList.remove('navmode'); try { map.easeTo({ pitch: 0, bearing: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 } }); } catch (e) {} } map.getSource('route').setData({ type: 'FeatureCollection', features: [] }); $('rbar').style.display = 'none'; activeRoute = null; clearSel(true); zoneWarn(null); if (panelOpen() && ptab === 'rota') renderPanel(); }

/* ---------- dia e noite ---------- */
var themeMode = store.get('cwb.theme', 'auto'), themeNow = 'dia';
function sunTimes(d, lat, lon) {
  var rad = Math.PI / 180, day = Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 0)) / 864e5);
  var g = 2 * Math.PI / 365 * (day - 1);
  var eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  var dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  var ha = Math.acos(Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(dec)) - Math.tan(lat * rad) * Math.tan(dec)) / rad;
  var base = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return { rise: new Date(base + (720 - 4 * (lon + ha) - eq) * 6e4), set: new Date(base + (720 - 4 * (lon - ha) - eq) * 6e4) };
}
function isNight() {
  var c = me || [-49.27, -25.43], now = new Date(), t = sunTimes(now, c[1], c[0]);
  return now < t.rise || now > t.set;
}
function applyTheme(force) {
  var want = themeMode === 'auto' ? (isNight() ? 'noite' : 'dia') : themeMode;
  if (want === themeNow && !force) return;
  themeNow = want; C = want === 'noite' ? NOITE : PALETA;
  document.documentElement.classList.toggle('night', want === 'noite');
  var meta = document.querySelector('meta[name=theme-color]'); if (meta) meta.content = want === 'noite' ? '#0c0f16' : '#1a2232';
  if (!map || !map.getStyle()) return;
  buildStyle(C).layers.forEach(function (l) {
    if (!map.getLayer(l.id) || !l.paint) return;
    Object.keys(l.paint).forEach(function (k) { try { map.setPaintProperty(l.id, k, l.paint[k]); } catch (e) {} });
  });
  [['obld', 'fill-color', C.bld], ['obld', 'fill-outline-color', C.bldEdge], ['obld-shade', 'fill-color', C.bldShade], ['opoi', 'text-color', C.poiText], ['opoi', 'text-halo-color', C.poiHalo]].forEach(function (p) {
    if (map.getLayer(p[0])) try { map.setPaintProperty(p[0], p[1], p[2]); } catch (e) {}
  });
}

/* ---------- navegação (trajeto em andamento) ---------- */
var NAV = null, navMute = store.get('cwb.navmute', false), navFollow = true, lastReroute = 0, offCount = 0;
var MOD = { left: 'à esquerda', right: 'à direita', 'slight left': 'levemente à esquerda', 'slight right': 'levemente à direita', 'sharp left': 'fortemente à esquerda', 'sharp right': 'fortemente à direita', uturn: 'retorne', straight: 'em frente' };
function stepText(s) {
  var m = s.modifier || 'straight', mod = MOD[m] || '';
  if (s.type === 'arrive') return 'Você chegou ao destino';
  if (s.type === 'depart') return 'Siga' + (s.name ? ' pela ' + s.name : '');
  if (s.type === 'roundabout' || s.type === 'rotary' || s.type === 'roundabout turn') return 'Na rotatória, pegue a ' + (s.exit || 1) + 'ª saída';
  if (m === 'uturn') return 'Faça o retorno';
  if (s.type === 'continue' || s.type === 'new name') return m === 'straight' ? 'Continue em frente' : 'Mantenha-se ' + mod;
  if (s.type === 'merge') return 'Entre ' + mod;
  if (s.type === 'on ramp') return 'Pegue a alça ' + mod;
  if (s.type === 'off ramp') return 'Saia ' + mod;
  if (s.type === 'fork') return 'Na bifurcação, mantenha-se ' + mod;
  return m === 'straight' ? 'Siga em frente' : 'Vire ' + mod;
}
function stepIcon(s) {
  var m = s.modifier || 'straight', rot = { straight: 0, 'slight right': 35, right: 90, 'sharp right': 135, 'slight left': -35, left: -90, 'sharp left': -135 }[m] || 0;
  if (s.type === 'arrive') return '<svg viewBox="0 0 48 48"><path d="M24 44s-13-12.4-13-22a13 13 0 0 1 26 0c0 9.6-13 22-13 22z" fill="#fff"/><circle cx="24" cy="22" r="5" fill="#e8458f"/></svg>';
  if (s.type === 'roundabout' || s.type === 'rotary') return '<svg viewBox="0 0 48 48"><circle cx="24" cy="22" r="8" fill="none" stroke="#fff" stroke-width="4"/><path d="M24 44V30M30 16l7-7M33 9h4v4" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  if (m === 'uturn') return '<svg viewBox="0 0 48 48"><path d="M30 42V18a8 8 0 0 0-16 0v12" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/><path d="M7 25l7 9 7-9" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  if (rot === 0) return '<svg viewBox="0 0 48 48"><path d="M24 44V8M13 18 24 6l11 12" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var tf = (rot < 0 ? 'translate(48 0) scale(-1 1) ' : '') + (Math.abs(rot) === 35 ? 'rotate(-28 24 30)' : Math.abs(rot) === 135 ? 'rotate(35 24 30)' : '');
  return '<svg viewBox="0 0 48 48"><g transform="' + tf + '"><path d="M16 44V27c0-6 4-10 10-10h11" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><path d="M30 8l9 9-9 9" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></g></svg>';
}
function localXY(c, o) { var k = Math.cos(o[1] * Math.PI / 180) * 111320; return [(c[0] - o[0]) * k, (c[1] - o[1]) * 110540]; }
function projectOnRoute(p) {
  var cs = NAV.coords, best = { d: 1e12, along: 0, i: 0 };
  for (var i = 0; i < cs.length - 1; i++) {
    var a = localXY(cs[i], p), b = localXY(cs[i + 1], p), dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
    var t = L2 ? Math.max(0, Math.min(1, -(a[0] * dx + a[1] * dy) / L2)) : 0, x = a[0] + t * dx, y = a[1] + t * dy, d = Math.sqrt(x * x + y * y);
    if (d < best.d) best = { d: d, along: NAV.cum[i] + t * (NAV.cum[i + 1] - NAV.cum[i]), i: i };
  }
  return best;
}
function bearingAt(i) {
  var a = NAV.coords[i], b = NAV.coords[Math.min(i + 1, NAV.coords.length - 1)], r = Math.PI / 180;
  var y = Math.sin((b[0] - a[0]) * r) * Math.cos(b[1] * r), x = Math.cos(a[1] * r) * Math.sin(b[1] * r) - Math.sin(a[1] * r) * Math.cos(b[1] * r) * Math.cos((b[0] - a[0]) * r);
  return (Math.atan2(y, x) / r + 360) % 360;
}
function say(t) {
  if (navMute || !window.speechSynthesis) return;
  try { var u = new SpeechSynthesisUtterance(t); u.lang = 'pt-BR'; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch (e) {}
}
function startNav(rt, dest, label, live) {
  var cs = rt.geometry.coordinates, cum = [0];
  for (var i = 1; i < cs.length; i++) cum.push(cum[i - 1] + dist(cs[i - 1], cs[i]));
  NAV = { dest: dest, label: label, coords: cs, cum: cum, total: cum[cum.length - 1], dur: rt.duration, live: live, stepIdx: -1, warned: {}, steps: [] };
  (rt.legs || []).forEach(function (lg) { (lg.steps || []).forEach(function (s) {
    NAV.steps.push({ type: s.maneuver.type, modifier: s.maneuver.modifier, exit: s.maneuver.exit, name: s.name || s.ref || '', loc: s.maneuver.location });
  }); });
  NAV.steps.forEach(function (s) { s.along = projectOnRoute(s.loc).along; });
  document.documentElement.classList.add('navmode'); hideCard(); closePanel(); $('res').style.display = 'none';
  $('rbar').style.display = 'none'; navFollow = live;
  if (live) { try { map.setMaxPitch(60); } catch (e) {} follow = true; }
  $('navmute').setAttribute('aria-pressed', !navMute);
  keepAwake(true); startCompass();
  navUpdate(true);
}
function endNav(msg) {
  if (!NAV) return; zoneWarn(null);
  NAV = null; document.documentElement.classList.remove('navmode'); keepAwake(false);
  try { map.easeTo({ pitch: 0, bearing: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: 800 }); } catch (e) {}
  setTimeout(function () { try { map.setMaxPitch(0); } catch (e) {} }, 900);
  clearRoute(); if (msg) toast(msg);
}
function navUpdate(first) {
  if (!NAV) return;
  var pos = NAV.live && me ? me : NAV.coords[0], pr = projectOnRoute(pos), along = pr.along;
  navZoneCheck(along);
  var remain = Math.max(0, NAV.total - along), secs = NAV.dur * (NAV.total ? remain / NAV.total : 0);
  var next = null, idx = -1;
  for (var i = 0; i < NAV.steps.length; i++) if (NAV.steps[i].along > along + 8 && NAV.steps[i].type !== 'depart') { next = NAV.steps[i]; idx = i; break; }
  if (!next) next = NAV.steps[NAV.steps.length - 1] || { type: 'arrive' };
  var dNext = Math.max(0, (next.along || NAV.total) - along);
  var after = NAV.steps[idx + 1];
  $('navicon').innerHTML = stepIcon(next);
  $('navdist').textContent = fmtDist(dNext);
  $('navtext').textContent = stepText(next);
  $('navstreet').textContent = next.type === 'arrive' ? (NAV.label || '') : (next.name || '');
  $('navthen').innerHTML = after && after.type !== 'depart' ? 'Depois <span class="ni">' + stepIcon(after) + '</span> ' + esc(after.type === 'arrive' ? 'destino' : (after.name || stepText(after))) : '';
  $('navthen').style.display = after ? '' : 'none';
  $('navtime').textContent = fmtTime(secs);
  var eta = new Date(Date.now() + secs * 1000);
  $('navinfo').textContent = fmtDist(remain) + ' · chegada ' + pad(eta.getHours()) + ':' + pad(eta.getMinutes());
  if (idx !== NAV.stepIdx) { NAV.stepIdx = idx; if (!first || NAV.live) say((next.type === 'arrive' ? '' : 'Em ' + fmtDist(dNext) + ', ') + stepText(next).toLowerCase() + (next.name && next.type !== 'arrive' ? ', na ' + next.name : '')); }
  else if (dNext < 150 && !NAV.warned[idx] && NAV.live) { NAV.warned[idx] = 1; say(stepText(next) + (next.name ? ', na ' + next.name : '')); }
  if (NAV.live && me) {
    if (remain < 30) return endNav('Você chegou' + (NAV.label ? ' a ' + NAV.label : ''));
    if (pr.d > 60) { offCount++; if (offCount >= 2 && Date.now() - lastReroute > 15000) { lastReroute = Date.now(); offCount = 0; toast('Recalculando a rota…'); say('Recalculando'); routeTo(NAV.dest, NAV.label, null, true); return; } } else offCount = 0;
    rotTo = bearingAt(pr.i); camTo = rotTo;
    if (navFollow && (first || Math.abs(map.getPitch() - 50) > 2)) {
      var h = map.getContainer().clientHeight;
      map.easeTo({ center: disp || me, bearing: camTo, pitch: 50, zoom: Math.max(16.5, Math.min(18, map.getZoom())), padding: { top: h * 0.38, bottom: 90, left: 0, right: 0 }, duration: 1200 });
    }
    kickMe();
  } else if (first) {
    var bb = new maplibregl.LngLatBounds(); NAV.coords.forEach(function (c) { bb.extend(c); });
    map.fitBounds(bb, { padding: { top: 200, bottom: 160, left: 40, right: 40 }, maxZoom: 16 });
  }
}

/* ---------- localização ---------- */
function meEl() {
  var el = document.createElement('div'); el.className = 'me';
  el.innerHTML = '<svg width="48" height="48" viewBox="0 0 48 48"><circle cx="24" cy="24" r="19" fill="none" stroke="#fff" stroke-width="3.2" stroke-dasharray="22.3 7.5" transform="rotate(-72 24 24)"/>' +
    '<circle cx="24" cy="24" r="10.5" fill="#2a2f3b" stroke="rgba(255,255,255,.35)" stroke-width="1"/><path d="M24 17.2 29.2 28.6 24 26 18.8 28.6z" fill="#fff"/></svg>';
  return el;
}
function startLocate(fly) {
  if (!navigator.geolocation) { toast('Localização indisponível neste aparelho'); return; }
  if (watchId === null) watchId = navigator.geolocation.watchPosition(onPos, onPosErr, { enableHighAccuracy: true, maximumAge: 0, timeout: 27000 });
  if (me) { if (fly) { follow = true; $('loc').classList.add('on'); map.easeTo({ center: me, zoom: Math.max(map.getZoom(), 16.5) }); } }
  else pendingFly = true;
}
function inRegion(c) { return c[0] > R.w && c[0] < R.e && c[1] > R.s && c[1] < R.n; }
/* posição filtrada: descarta leituras ruins, suaviza o tremido e encaixa na rota durante a navegação */
var fix = null, rawAcc = 0, weakWarned = false, compassHd = null, compassOn = false, lastCourse = null;
function filterFix(p) {
  var c = [p.coords.longitude, p.coords.latitude], acc = Math.max(3, p.coords.accuracy || 50), t = p.timestamp || Date.now();
  rawAcc = acc;
  if (fix && acc > 120 && fix.acc < 50 && t - fix.t < 20000) return null;
  if (!fix || acc <= 12 || t - fix.t > 15000) { fix = { c: c, acc: acc, t: t }; return fix; }
  var d = dist(fix.c, c), sp = p.coords.speed;
  if (d > Math.max(acc, fix.acc) * 1.5 || (sp != null && sp > 4)) { fix = { c: c, acc: acc, t: t }; return fix; }
  var dt = Math.max(0.5, (t - fix.t) / 1000), v1 = fix.acc * fix.acc + dt * 4, v2 = acc * acc, w = v1 / (v1 + v2);
  fix = { c: [fix.c[0] + (c[0] - fix.c[0]) * w, fix.c[1] + (c[1] - fix.c[1]) * w], acc: Math.sqrt(v1 * v2 / (v1 + v2)), t: t };
  return fix;
}
function showAcc() {
  if (!map || !map.getSource('acc') || !me) return;
  map.getSource('acc').setData({ type: 'Feature', properties: { r: Math.round(fix ? fix.acc : rawAcc) }, geometry: { type: 'Point', coordinates: disp || me } });
}
/* movimento suave: o cursor desliza da posição mostrada até a nova leitura no tempo entre duas leituras */
var disp = null, dispFrom = null, dispTo = null, dispT0 = 0, dispDur = 1000, lastFixT = 0, rotTo = null, rotDisp = null, camTo = null, animOn = false, animN = 0;
function moveMe(c) {
  var now = performance.now(), gap = lastFixT ? Math.min(3000, Math.max(500, now - lastFixT)) : 800; lastFixT = now;
  if (!disp || dist(disp, c) > 400) { disp = c.slice(); dispFrom = c.slice(); }
  else dispFrom = disp.slice();
  dispTo = c.slice(); dispT0 = now; dispDur = gap * 1.1;
  if (meMarker) meMarker.setLngLat(disp);
  kickMe();
}
function kickMe() { if (!animOn && meMarker) { animOn = true; requestAnimationFrame(animMe); } }
function angStep(from, to, k) { if (from == null) return to; var d = ((to - from + 540) % 360) - 180; return Math.abs(d) < 0.3 ? to : (from + d * k + 360) % 360; }
function animMe(now) {
  if (!meMarker) { animOn = false; return; }
  var busy = false;
  if (dispTo) {
    var t = Math.min(1, (now - dispT0) / dispDur);
    disp = [dispFrom[0] + (dispTo[0] - dispFrom[0]) * t, dispFrom[1] + (dispTo[1] - dispFrom[1]) * t];
    meMarker.setLngLat(disp); if (t < 1) busy = true; else { disp = dispTo.slice(); dispTo = null; }
    if (++animN % 5 === 0 || !busy) showAcc();
  }
  if (rotTo != null && rotDisp !== rotTo) { rotDisp = angStep(rotDisp, rotTo, 0.12); meMarker.setRotation(rotDisp); if (rotDisp !== rotTo) busy = true; }
  if (disp && !map.isEasing() && !picking()) {
    if (NAV && NAV.live && navFollow) {
      var b = map.getBearing(), nb = camTo == null ? b : angStep(b, camTo, 0.08);
      map.jumpTo({ center: disp, bearing: nb }); if (camTo != null && nb !== camTo) busy = true;
    } else if (follow && !NAV) map.setCenter(disp);
  }
  if (busy) requestAnimationFrame(animMe); else animOn = false;
}
function heading() {
  if (lastCourse != null) return lastCourse;
  return compassHd;
}
function startCompass() {
  if (compassOn) return;
  var on = function (e) {
    var h = e.webkitCompassHeading != null ? e.webkitCompassHeading : (e.absolute && e.alpha != null ? 360 - e.alpha : null);
    if (h == null || isNaN(h)) return;
    var so = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
    h = (h + so + 360) % 360;
    compassHd = compassHd == null ? h : (compassHd + ((((h - compassHd) % 360) + 540) % 360 - 180) * 0.25 + 360) % 360;
    if (meMarker && !(NAV && NAV.live) && lastCourse == null) { rotTo = compassHd; kickMe(); }
  };
  var go = function () { compassOn = true; window.addEventListener('ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation', on, true); };
  try {
    if (window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === 'function') DeviceOrientationEvent.requestPermission().then(function (r) { if (r === 'granted') go(); }).catch(function () {});
    else if (window.DeviceOrientationEvent) go();
  } catch (e) {}
}
var wakeLock = null;
function keepAwake(on) {
  try {
    if (on && navigator.wakeLock && !wakeLock) navigator.wakeLock.request('screen').then(function (l) { wakeLock = l; l.addEventListener('release', function () { wakeLock = null; }); }).catch(function () {});
    else if (!on && wakeLock) { wakeLock.release(); wakeLock = null; }
  } catch (e) {}
}
document.addEventListener('visibilitychange', function () { if (!document.hidden && NAV) keepAwake(true); });
function onPos(p) {
  var f = filterFix(p);
  if (!f) return;
  var prev = me; me = f.c.slice();
  if (p.coords.heading != null && !isNaN(p.coords.heading) && (p.coords.speed || 0) > 1.2) lastCourse = p.coords.heading;
  else if ((p.coords.speed || 0) < 0.6) lastCourse = null;
  if (NAV && NAV.live) { var sn = projectOnRoute(me); if (sn.d < 25) { var cs = NAV.coords[sn.i], ce = NAV.coords[Math.min(sn.i + 1, NAV.coords.length - 1)], seg = NAV.cum[sn.i + 1] - NAV.cum[sn.i] || 1, t = (sn.along - NAV.cum[sn.i]) / seg; me = [cs[0] + (ce[0] - cs[0]) * t, cs[1] + (ce[1] - cs[1]) * t]; } }
  if (!meMarker) meMarker = new maplibregl.Marker({ element: meEl(), rotationAlignment: 'map', pitchAlignment: 'map' }).setLngLat(me).addTo(map);
  var hd = heading(); if (hd != null && !(NAV && NAV.live)) rotTo = hd;
  moveMe(me);
  if (rawAcc > 80 && !weakWarned) { weakWarned = true; toast('Sinal de GPS fraco (margem de ' + fmtDist(rawAcc) + '). Ative o GPS do aparelho em alta precisão e fique ao ar livre.'); }
  if (rawAcc < 30) weakWarned = false;

  if (pendingFly) {
    pendingFly = false;
    if (quietStart) { quietStart = false; } else { follow = true; $('loc').classList.add('on'); disp = me.slice(); dispTo = null; map.flyTo({ center: me, zoom: 16.5 }); }
  } else if (NAV) navUpdate();
  if (routeDest) routeTo(routeDest.c, routeDest.l);
  autoMark(p.coords.accuracy);
  if (rawAcc <= 45) { expMark(me); checkCollect(); }
  if (rawAcc <= 150) revealPath(me);
  if (rawAcc <= 30) colCheck(me, rawAcc);
  checkArea();
  pushLoc(p.coords.accuracy, p.coords.heading);
}
function onPosErr(e) {
  pendingFly = false;
  toast(e.code === 1 ? 'Permissão de localização negada. Libere nas configurações do navegador.' : 'Não foi possível obter sua localização');
  if (e.code === 1 && watchId !== null) { navigator.geolocation.clearWatch(watchId); watchId = null; }
}
function autoMark(acc) {
  if (!autoVisit || !me || acc > 35 || map.getZoom() < 14.5) return;
  var p = map.project(me), c = map.getCanvas();
  if (p.x < 0 || p.y < 0 || p.x > c.clientWidth || p.y > c.clientHeight) return;
  var fs = map.queryRenderedFeatures([[p.x - 4, p.y - 4], [p.x + 4, p.y + 4]], { layers: BLD() });
  var n = 0; fs.forEach(function (f) { if (addVisit(f.geometry)) n++; });
  if (n) toast('Construção marcada como visitada');
}
function autoLocate() {
  try {
    navigator.permissions && navigator.permissions.query({ name: 'geolocation' }).then(function (s) { if (s.state === 'granted') { quietStart = true; startLocate(false); } }).catch(function () {});
  } catch (e) {}
}

/* ---------- endereços (busca reutilizável) ---------- */
var gsSeq = 0;
function geoSearch(q, cb) {
  var id = ++gsSeq;
  if (q.trim().length < 3) return cb([]);
  return remoteSearch(q, function (list) { if (id === gsSeq) cb(list); });
  fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&bounded=1&accept-language=pt-BR&viewbox=' + [R.w, R.n, R.e, R.s].join(',') + '&q=' + encodeURIComponent(q))
    .then(function (r) { return r.json(); })
    .then(function (list) {
      if (id !== gsSeq) return;
      cb(list.filter(function (r) { return inRegionPoly([+r.lon, +r.lat]); }).map(function (r) {
        var parts = String(r.display_name).split(', ');
        return { c: [+r.lon, +r.lat], label: r.name || parts[0], sub: parts.slice(1, 4).join(', ') };
      }));
    }).catch(function () { if (id === gsSeq) toast('Busca de endereço indisponível sem internet'); });
}
function addrList(box, list, pick) {
  box.innerHTML = list.length ? list.map(function (r, i) { return '<button type="button" data-i="' + i + '"><b>' + esc(r.label) + '</b><small>' + esc(r.sub) + '</small></button>'; }).join('') : '';
  [].forEach.call(box.querySelectorAll('button'), function (b) { b.onclick = function (e) { e.stopPropagation(); pick(list[+b.dataset.i]); }; });
}

/* ---------- busca com autocompletar ---------- */
var sT = null, sSeq = 0, sItems = [], sSel = -1, sLocal = [], sRemote = [];
function norm(t) { return String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }
function matches(name, q) {
  var n = norm(name), w = norm(q).trim(); if (!w) return false;
  return n.indexOf(w) === 0 || n.indexOf(' ' + w) > -1;
}
var UF = { 'Acre': 'AC', 'Alagoas': 'AL', 'Amapá': 'AP', 'Amazonas': 'AM', 'Bahia': 'BA', 'Ceará': 'CE', 'Distrito Federal': 'DF', 'Espírito Santo': 'ES', 'Goiás': 'GO', 'Maranhão': 'MA', 'Mato Grosso': 'MT', 'Mato Grosso do Sul': 'MS', 'Minas Gerais': 'MG', 'Pará': 'PA', 'Paraíba': 'PB', 'Paraná': 'PR', 'Pernambuco': 'PE', 'Piauí': 'PI', 'Rio de Janeiro': 'RJ', 'Rio Grande do Norte': 'RN', 'Rio Grande do Sul': 'RS', 'Rondônia': 'RO', 'Roraima': 'RR', 'Santa Catarina': 'SC', 'São Paulo': 'SP', 'Sergipe': 'SE', 'Tocantins': 'TO' };
function lockTag(r) { if (!isUnlocked(r.c)) r.sub = (r.sub ? r.sub + ' · ' : '') + 'área bloqueada'; return r; }
function remoteSearch(q, cb) {
  var c = map ? map.getCenter() : { lng: -49.27, lat: -25.43 };
  fetch('https://photon.komoot.io/api/?limit=8&lat=' + c.lat.toFixed(4) + '&lon=' + c.lng.toFixed(4) + '&bbox=-74.1,-33.8,-34.7,5.3&q=' + encodeURIComponent(q))
    .then(function (r) { if (!r.ok) throw new Error('photon'); return r.json(); })
    .then(function (j) {
      cb((j.features || []).map(function (f) {
        var p = f.properties || {}, street = p.street ? p.street + (p.housenumber ? ', ' + p.housenumber : '') : '';
        var label = p.name || street || p.city || 'Endereço';
        var sub = [p.name ? street : '', p.district || p.locality || '', p.city || p.county || '', UF[p.state] || ''].filter(Boolean).join(', ');
        return lockTag({ c: f.geometry.coordinates, label: label, sub: sub, cc: p.countrycode });
      }).filter(function (r) { return !r.cc || r.cc === 'BR'; }));
    })
    .catch(function () {
      fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&countrycodes=br&accept-language=pt-BR&viewbox=' + [c.lng - 1, c.lat + 1, c.lng + 1, c.lat - 1].join(',') + '&q=' + encodeURIComponent(q))
        .then(function (r) { return r.json(); })
        .then(function (list) {
          cb(list.map(function (r) {
            var parts = String(r.display_name).split(', ');
            return lockTag({ c: [+r.lon, +r.lat], label: r.name || parts[0], sub: parts.slice(1, 4).join(', ') });
          }));
        }).catch(function () { toast('Busca indisponível sem internet'); cb([]); });
    });
}
function suggestLocal(q) {
  if (q.trim().length < 2) { sLocal = []; sRemote = []; drawSuggest(); return; }
  var out = [];
  tasks.forEach(function (t) { if (!t.done && matches(t.title, q)) out.push({ kind: 'task', id: t.id, label: t.title, sub: TYPES[t.type].label, icon: taskIcon(t), c: t.c }); });
  LANDMARKS.forEach(function (l, i) { if (matches(l.n, q)) out.push({ kind: 'tour', i: i, label: l.n, sub: 'Ponto turístico', icon: 'ic|' + TOUR + '|' + l.g + '|0', c: l.c }); });
  PARKS.forEach(function (p, i) { if (p.n !== 'Parque' && matches(p.n, q)) out.push({ kind: 'park', i: i, label: p.n, sub: 'Parque', icon: 'ic|8a4fd8|ffffff|tree|0', c: p.c }); });
  RISK.forEach(function (z, i) { if (matches(z.n, q)) out.push({ kind: 'risk', i: i, label: z.n, sub: 'Área de risco · ' + z.k, icon: 'ic|e0313b|ffffff|alert|0', c: z.c }); });
  try {
    var seen = {};
    map.querySourceFeatures('om', { sourceLayer: 'poi' }).forEach(function (f) {
      var nm = f.properties.name; if (!nm || seen[nm] || !matches(nm, q)) return; seen[nm] = 1;
      var cat = poiCat(f.properties); if (cat === 'fun-tree' || LANDMARKS.some(function (l) { return norm(l.n) === norm(nm); })) return;
      out.push({ kind: 'place', label: nm, sub: CAT_NAME[cat] || 'Local', icon: POI_ICONS[cat], c: f.geometry.coordinates });
    });
  } catch (e) {}
  if (me) out.sort(function (a, b) { return (a.kind === 'place') - (b.kind === 'place') || dist(me, a.c) - dist(me, b.c); });
  sLocal = out.slice(0, 6); drawSuggest();
}
function doSearch(q) {
  var id = ++sSeq;
  if (q.trim().length < 2) { sRemote = []; drawSuggest(); return; }
  remoteSearch(q, function (list) {
    if (id !== sSeq) return;
    var names = {}; sLocal.forEach(function (s) { names[norm(s.label)] = 1; });
    sRemote = list.filter(function (r) { return !names[norm(r.label)]; }).map(function (r) { r.kind = 'addr'; return r; });
    drawSuggest();
  });
}
function drawSuggest() {
  var box = $('res'); sItems = sLocal.concat(sRemote); sSel = -1;
  if (!sItems.length) { box.style.display = $('q').value.trim().length >= 2 && sRemote !== null ? 'none' : 'none'; box.innerHTML = ''; return; }
  box.innerHTML = sItems.map(function (r, i) {
    var ic = r.icon ? '<img src="' + iconURL(r.icon) + '" alt="">' : '<span class="ri"><svg width="16" height="16" viewBox="0 0 24 24"><path d="M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11z" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="10" r="2.3" fill="currentColor"/></svg></span>';
    return '<button role="option" data-i="' + i + '" id="opt' + i + '">' + ic + '<span><b>' + hl(r.label, $('q').value) + '</b><small>' + esc(r.sub || '') + (me ? ' · ' + fmtDist(dist(me, r.c)) : '') + '</small></span></button>';
  }).join('');
  box.style.display = 'block';
  [].forEach.call(box.querySelectorAll('button'), function (b) { b.onclick = function () { pickSuggest(sItems[+b.dataset.i]); }; });
}
function hl(label, q) {
  var n = norm(label), w = norm(q).trim(), i = n.indexOf(w); if (n.indexOf(' ' + w) > -1 && i !== 0) i = n.indexOf(' ' + w) + 1;
  if (!w || i < 0) return esc(label);
  return esc(label.slice(0, i)) + '<u>' + esc(label.slice(i, i + w.length)) + '</u>' + esc(label.slice(i + w.length));
}
function pickSuggest(r) {
  if (!r) return;
  $('res').style.display = 'none'; $('q').blur(); $('q').value = r.label; $('qx').style.display = 'grid';
  follow = false; $('loc').classList.remove('on');
  map.flyTo({ center: r.c, zoom: Math.max(map.getZoom(), 16.5) });
  if (r.kind === 'task') showTask(r.id);
  else if (r.kind === 'tour') showTour(r.i);
  else if (r.kind === 'park') showPark(r.i);
  else if (r.kind === 'risk') showZone({ zs: r.i });
  else setWaypoint(r.c, r.label, r.sub);
}
function searchKeys(e) {
  var box = $('res'), bs = box.querySelectorAll('button');
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    if (!bs.length) return; e.preventDefault();
    sSel = (sSel + (e.key === 'ArrowDown' ? 1 : -1) + bs.length) % bs.length;
    [].forEach.call(bs, function (b, i) { b.classList.toggle('act', i === sSel); });
    bs[sSel].scrollIntoView({ block: 'nearest' }); $('q').setAttribute('aria-activedescendant', 'opt' + sSel);
  } else if (e.key === 'Enter') {
    e.preventDefault(); clearTimeout(sT);
    if (sItems.length) pickSuggest(sItems[sSel > -1 ? sSel : 0]); else doSearch(this.value);
  } else if (e.key === 'Escape') { box.style.display = 'none'; }
}

/* ---------- favoritos (contorno verde-água e acesso rápido) ---------- */
var favs = store.get('cwb.favs', []);
function favKey(n, c) { return n + '@' + c[0].toFixed(5) + ',' + c[1].toFixed(5); }
function findFav(k) { for (var i = 0; i < favs.length; i++) if (favs[i].k === k) return favs[i]; return null; }
function isFav(k) { return !!findFav(k); }
function favIcon(icon) { var p = String(icon || POI_ICONS.shop).split('|').slice(0, 5); while (p.length < 5) p.push('0'); return p.join('|') + '|f'; }
function favAction(name, ll, cat, icon, refresh) {
  var k = favKey(name, ll), on = isFav(k);
  return { label: on ? 'Remover dos favoritos' : 'Favoritar', fn: function () {
    if (on) favs = favs.filter(function (f) { return f.k !== k; });
    else favs.push({ k: k, n: name, c: ll, cat: cat, icon: icon });
    store.set('cwb.favs', favs); renderFavs(); renderQuick();
    toast(on ? 'Removido dos favoritos' : name + ' agora está nos favoritos');
    if (refresh) refresh();
  } };
}
function renderFavs() {
  if (!map || !map.getSource('favs')) return;
  map.getSource('favs').setData({ type: 'FeatureCollection', features: favs.map(function (f) {
    return { type: 'Feature', properties: { k: f.k, n: f.n, icon: favIcon(f.icon) }, geometry: { type: 'Point', coordinates: f.c } };
  }) });
}
function showFav(k) {
  var f = findFav(k); if (!f) return;
  var t = catTint(f.cat);
  showCard({ sel: { c: f.c, pin: true }, icon: f.icon, title: f.n, sub: 'Favorito · ' + (CAT_NAME[f.cat] || 'Local'), color: '#2bbfae', avBg: t[1],
    rows: distRow(f.c),
    actions: [{ label: 'Iniciar trajeto', primary: true, fn: function () { routeTo(f.c, f.n); } },
      favAction(f.n, f.c, f.cat, f.icon, function () { hideCard(); }), createHere(f.c, f.n)].concat(meetActs(f.c, f.n)) });
}

/* ---------- pontos turísticos como colecionáveis ---------- */
var collected = store.get('cwb.collected', {});
function isCol(l) { return !!collected[l.n]; }
function colCount() { return LANDMARKS.filter(isCol).length; }
function tourIcon(l) { return isCol(l) ? 'ic|' + TOUR + '|' + l.g + '|0' : 'ic|6b7385|d9dee7|' + l.g + '|0'; }
function fmtDay(ts) { if (!ts) return ''; var d = new Date(ts); return 'em ' + pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear(); }
function collect(i, auto) {
  var l = LANDMARKS[i]; if (!l || isCol(l)) return;
  collected[l.n] = Date.now(); store.set('cwb.collected', collected); renderTour();
  banner('Ponto turístico descoberto', l.n, colCount() + ' de ' + LANDMARKS.length + ' descobertos', 'gold');
  if (panelOpen() && (ptab === 'locais' || ptab === 'progresso')) renderPanel();
}
function checkCollect() {
  if (!me) return;
  LANDMARKS.forEach(function (l, i) { if (!isCol(l) && dist(me, l.c) < 120) collect(i, true); });
}

/* ---------- faixa no estilo do jogo (missão cumprida, descobertas) ---------- */
var bannerT = null;
function banner(title, sub, small, tone) {
  var b = $('banner'); if (!b) return;
  b.className = 'show' + (tone ? ' ' + tone : '');
  b.innerHTML = '<div class="bt">' + esc(title) + '</div>' + (sub ? '<div class="bs">' + esc(sub) + '</div>' : '') + (small ? '<div class="bx">' + esc(small) + '</div>' : '');
  try { navigator.vibrate && navigator.vibrate([60, 40, 120]); } catch (e) {}
  clearTimeout(bannerT); bannerT = setTimeout(function () { b.className = ''; }, 4200);
}
var areaT = null;
function areaName(name, sub) {
  var a = $('area'); if (!a) return;
  a.innerHTML = '<b>' + esc(name) + '</b>' + (sub ? '<span>' + esc(sub) + '</span>' : '');
  a.className = 'show'; clearTimeout(areaT); areaT = setTimeout(function () { a.className = ''; }, 4500);
}

/* ---------- exploração por bairro (ruas percorridas em quadrículas de 100 m) ---------- */
var EXP = null, expCity = null, curBairro = -1, expDirty = false, lastExpPt = null;
var explored = {}; (store.get('cwb.exp', []) || []).forEach(function (id) { explored[id] = 1; });
function loadBairros() {
  fetch('bairros.json').then(function (r) { return r.json(); }).then(function (j) {
    var g = j.grid, cellB = new Map(), B = j.b.map(function (b, bi) {
      var ids = [], acc = 0; b.c.split(',').forEach(function (h) { acc += parseInt(h, 16); ids.push(acc); cellB.set(acc, bi); });
      var polys = b.t === 'P' ? [b.p] : b.p, bb = [180, 90, -180, -90];
      polys.forEach(function (pl) { pl[0].forEach(function (c) { bb[0] = Math.min(bb[0], c[0]); bb[1] = Math.min(bb[1], c[1]); bb[2] = Math.max(bb[2], c[0]); bb[3] = Math.max(bb[3], c[1]); }); });
      return { n: b.n, m: b.m, polys: polys, bb: bb, total: ids.length, got: 0, mid: [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2] };
    });
    EXP = { g: g, b: B, cell: cellB };
    Object.keys(explored).forEach(function (id) { var bi = cellB.get(+id); if (bi != null) B[bi].got++; else delete explored[id]; });
    if (!store.get('cwb.expvis', false)) { visited.forEach(function (f) { var c = centroid(f.geometry); if (c) expMarkBlock(c, true); }); store.set('cwb.expvis', true); }
    if (me) { expMark(me); checkArea(); }
    if (panelOpen() && ptab === 'progresso') renderPanel();
  }).catch(function () {});
}
function cellOf(c) { var g = EXP.g; return Math.floor((c[1] - g[1]) / g[3]) * g[4] + Math.floor((c[0] - g[0]) / g[2]); }
function expAdd(id) {
  if (explored[id]) return false;
  var bi = EXP.cell.get(id); if (bi == null) return false;
  explored[id] = 1; EXP.b[bi].got++; expDirty = true;
  var b = EXP.b[bi], pct = Math.floor(100 * b.got / b.total), prev = Math.floor(100 * (b.got - 1) / b.total);
  [25, 50, 75, 100].forEach(function (m) { if (pct >= m && prev < m) banner(m === 100 ? 'Bairro completo' : m + '% explorado', b.n, b.m, 'gold'); });
  return true;
}
function expAround(c) {
  var k = Math.cos(c[1] * Math.PI / 180) * 111320, r = 45;
  [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].forEach(function (o) { expAdd(cellOf([c[0] + o[0] / k, c[1] + o[1] / 110540])); });
}
function expMark(c) {
  if (!EXP || !c) return;
  if (lastExpPt) {
    var d = dist(lastExpPt, c);
    if (d > 15 && d < 2500) { var n = Math.ceil(d / 40); for (var i = 1; i < n; i++) expAround([lastExpPt[0] + (c[0] - lastExpPt[0]) * i / n, lastExpPt[1] + (c[1] - lastExpPt[1]) * i / n]); }
    else if (d <= 15) return;
  }
  expAround(c); lastExpPt = c.slice(); expSave();
}
function expMarkBlock(c, quiet) {
  if (!EXP) return;
  var k = Math.cos(c[1] * Math.PI / 180) * 111320;
  for (var dx = -1; dx <= 1; dx++) for (var dy = -1; dy <= 1; dy++) {
    var id = cellOf([c[0] + dx * 100 / k, c[1] + dy * 100 / 110540]);
    if (quiet) { if (!explored[id] && EXP.cell.has(id)) { explored[id] = 1; EXP.b[EXP.cell.get(id)].got++; expDirty = true; } }
    else expAdd(id);
  }
  expSave();
}
var expSaveT = null;
function expSave() {
  if (!expDirty || expSaveT) return;
  expSaveT = setTimeout(function () { expSaveT = null; expDirty = false; store.set('cwb.exp', Object.keys(explored).map(Number)); if (panelOpen() && ptab === 'progresso') renderPanel(); }, 15000);
}
function inPoly(c, polys) {
  for (var p = 0; p < polys.length; p++) {
    var inside = false, rings = polys[p];
    for (var r = 0; r < rings.length; r++) { if (ptIn(c, rings[r])) inside = !inside; }
    if (inside) return true;
  }
  return false;
}
function ptIn(c, ring) {
  var ins = false;
  for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    var xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
    if (((yi > c[1]) !== (yj > c[1])) && (c[0] < (xj - xi) * (c[1] - yi) / (yj - yi) + xi)) ins = !ins;
  }
  return ins;
}
function bairroAt(c) {
  if (!EXP) return -1;
  for (var i = 0; i < EXP.b.length; i++) { var b = EXP.b[i]; if (c[0] >= b.bb[0] && c[0] <= b.bb[2] && c[1] >= b.bb[1] && c[1] <= b.bb[3] && inPoly(c, b.polys)) return i; }
  return -1;
}
var areaCheckT = 0;
function checkArea() {
  if (!EXP || !me || Date.now() - areaCheckT < 4000) return;
  areaCheckT = Date.now();
  var bi = bairroAt(me);
  if (bi !== curBairro) {
    curBairro = bi;
    if (bi > -1) { var b = EXP.b[bi]; areaName(b.n, b.m + ' · ' + pctOf(b) + '% explorado'); }
  }
}
function pctOf(b) { return b.total ? Math.floor(100 * b.got / b.total) : 0; }
function cityStats() {
  var o = {}; EXP.b.forEach(function (b, i) { var c = o[b.m] = o[b.m] || { m: b.m, got: 0, total: 0, list: [] }; c.got += b.got; c.total += b.total; c.list.push(i); });
  return ['Curitiba', 'São José dos Pinhais', 'Campo Largo', 'Criciúma'].map(function (m) { return o[m]; }).filter(Boolean);
}
function bar(p) { return '<span class="pbar"><i style="width:' + Math.max(p > 0 ? 2 : 0, Math.min(100, p)) + '%"></i></span>'; }
function progressHTML() {
  var h = '';
  var doneT = tasks.filter(function (t) { return t.done && t.type !== 'place'; }).length;
  h += '<div class="psec">Resumo</div>';
  h += prow({ t: 'Pontos turísticos', s: colCount() + ' de ' + LANDMARKS.length + ' descobertos', icon: '<img src="' + iconURL('ic|' + TOUR + '|star|0') + '" alt="">', data: 'data-t2="locais"', right: CHEV });
  h += prow({ t: 'Missões cumpridas', s: doneT ? doneT + (doneT === 1 ? ' missão' : ' missões') : 'Nenhuma ainda', icon: '<img src="' + iconURL('ic|ee4f9b|111111|trophy|0') + '" alt="">', data: 'data-t2="missoes"', right: CHEV });
  if (!EXP) return h + '<p class="info">Carregando os bairros…</p>';
  if (curBairro > -1) { var cb = EXP.b[curBairro]; h += '<div class="psec">Você está em</div>' + prow({ t: cb.n + ' · ' + pctOf(cb) + '%', s: cb.m, icon: '<img src="' + iconURL('ic|2bbfae|ffffff|home|0') + '" alt="">', data: 'data-bairro="' + curBairro + '"', right: bar(pctOf(cb)) }); }
  h += '<div class="psec">Exploração por cidade</div><p class="info">Sobe conforme você percorre as ruas (a pé ou de carro) e marca construções como visitadas.</p>';
  cityStats().forEach(function (c) {
    var p = c.total ? Math.floor(1000 * c.got / c.total) / 10 : 0, open = expCity === c.m;
    h += prow({ t: c.m + ' · ' + String(p).replace('.', ',') + '%', s: c.list.length + ' bairros · toque para ' + (open ? 'fechar' : 'ver'), icon: '<img src="' + iconURL('ic|1d2232|f2c230|flag|0') + '" alt="">', data: 'data-city="' + esc(c.m) + '"', right: bar(p) });
    if (open) h += c.list.slice().sort(function (a, b) { return (EXP.b[b].got / EXP.b[b].total) - (EXP.b[a].got / EXP.b[a].total) || EXP.b[a].n.localeCompare(EXP.b[b].n); }).map(function (i) {
      var b = EXP.b[i], q = pctOf(b);
      return prow({ t: b.n, s: q + '% explorado', cls: 'sub' + (q ? '' : ' dim'), data: 'data-bairro="' + i + '"', right: bar(q) });
    }).join('');
  });
  return h;
}

/* ---------- zonas de perigo no trajeto ---------- */
var zoneFeats = [];
function ringBB(r) { var b = [180, 90, -180, -90]; r.forEach(function (c) { b[0] = Math.min(b[0], c[0]); b[1] = Math.min(b[1], c[1]); b[2] = Math.max(b[2], c[0]); b[3] = Math.max(b[3], c[1]); }); return b; }
function zoneName(f) { var p = f.properties; if (p.zs != null && RISK[p.zs]) return RISK[p.zs].n; var n = null; newsZones.forEach(function (z) { if (z.id === p.zn) n = z.place; }); return n || 'zona de perigo'; }
function routeZones(cs) {
  var hits = [], seen = {}, along = 0;
  if (!zonesOn || !zoneFeats.length) return hits;
  for (var i = 0; i < cs.length; i++) {
    if (i) along += dist(cs[i - 1], cs[i]);
    var pts = [cs[i]];
    if (i) { var d = dist(cs[i - 1], cs[i]), n = Math.floor(d / 25); for (var k = 1; k < n; k++) pts.push([cs[i - 1][0] + (cs[i][0] - cs[i - 1][0]) * k / n, cs[i - 1][1] + (cs[i][1] - cs[i - 1][1]) * k / n]); }
    for (var q = 0; q < pts.length; q++) {
      var c = pts[q];
      for (var z = 0; z < zoneFeats.length; z++) {
        var f = zoneFeats[z], b = f.bb;
        if (seen[z] || c[0] < b[0] || c[0] > b[2] || c[1] < b[1] || c[1] > b[3]) continue;
        if (ptIn(c, f.geometry.coordinates[0])) { seen[z] = 1; hits.push({ z: z, name: zoneName(f), along: along, c: c }); }
      }
    }
  }
  return hits;
}
function osrm(pts, extra) {
  return fetch('https://router.project-osrm.org/route/v1/driving/' + pts.map(function (p) { return p[0] + ',' + p[1]; }).join(';') + '?overview=full&geometries=geojson&steps=true' + (extra || ''))
    .then(function (r) { return r.json(); }).then(function (j) { return (j && j.routes) || []; });
}
function zoneOut(h, cs) {
  var f = zoneFeats[h.z], ring = f.geometry.coordinates[0], c = [0, 0];
  ring.forEach(function (p) { c[0] += p[0]; c[1] += p[1]; }); c = [c[0] / ring.length, c[1] / ring.length];
  var R = 0; ring.forEach(function (p) { R = Math.max(R, dist(c, p)); });
  var pr = projectPts(cs, h.c), a = cs[Math.max(0, pr - 1)], b = cs[Math.min(cs.length - 1, pr + 1)];
  var k = Math.cos(c[1] * Math.PI / 180) * 111320, vx = (b[0] - a[0]) * k, vy = (b[1] - a[1]) * 110540, L = Math.hypot(vx, vy) || 1, off = R + 300;
  var nx = -vy / L, ny = vx / L;
  return [[c[0] + nx * off / k, c[1] + ny * off / 110540], [c[0] - nx * off / k, c[1] - ny * off / 110540]];
}
function projectPts(cs, c) { var best = 0, bd = 1e12; for (var i = 0; i < cs.length; i++) { var d = dist(cs[i], c); if (d < bd) { bd = d; best = i; } } return best; }
function safestRoute(org, dest) {
  var score = function (rt) { var h = routeZones(rt.geometry.coordinates); return { rt: rt, hits: h, s: h.length * 1e6 + rt.duration }; };
  return osrm([org, dest], '&alternatives=3').then(function (rs) {
    var all = rs.map(score).sort(function (a, b) { return a.s - b.s; });
    if (!all.length) throw new Error('sem rota');
    if (!all[0].hits.length) return all[0];
    var vias = zoneOut(all[0].hits[0], all[0].rt.geometry.coordinates);
    return Promise.all(vias.map(function (v) { return osrm([org, v, dest]).catch(function () { return []; }); })).then(function (more) {
      more.forEach(function (rs2) { if (rs2[0]) all.push(score(rs2[0])); });
      all.sort(function (a, b) { return a.s - b.s; });
      return all[0];
    });
  });
}
function zoneWarn(hits) {
  var w = $('zwarn'); if (!w) return;
  if (!hits || !hits.length) { w.style.display = 'none'; return; }
  var names = hits.map(function (h) { return h.name; }).filter(function (n, i, a) { return a.indexOf(n) === i; });
  w.innerHTML = '<div class="zt"><svg width="20" height="20" viewBox="0 0 24 24"><g fill="#fff">' + GL.alert + '</g></svg><span>O trajeto passa por ' + (names.length === 1 ? 'uma zona de perigo: ' : names.length + ' zonas de perigo: ') + esc(names.slice(0, 3).join(', ')) + '</span></div>' +
    '<div class="za"><button class="btn p" id="zavoid">Desviar</button><button class="btn" id="zkeep">Seguir assim</button></div>';
  w.style.display = 'block';
  $('zavoid').onclick = function () { w.innerHTML = '<div class="zt"><span>Procurando um caminho por fora…</span></div>'; avoidZones(); };
  $('zkeep').onclick = function () { w.style.display = 'none'; };
}
function avoidZones() {
  if (!NAV) return;
  var org = NAV.live && me ? me : NAV.coords[0], dest = NAV.dest, label = NAV.label, live = NAV.live;
  safestRoute(org, dest).then(function (best) {
    var before = NAV ? (NAV.hits || []).length : 0;
    if (best.hits.length >= before) { $('zwarn').innerHTML = '<div class="zt"><span>Não há caminho razoável que evite todas as zonas. Siga com atenção.</span></div>'; setTimeout(function () { zoneWarn(null); }, 5000); }
    else { zoneWarn(null); toast(best.hits.length ? 'Rota alterada: passa por menos zonas de perigo' : 'Rota alterada para evitar as zonas de perigo'); }
    if (best.hits.length < before) {
      map.getSource('route').setData({ type: 'Feature', properties: {}, geometry: best.rt.geometry });
      activeRoute = { label: label, dist: best.rt.distance, time: best.rt.duration };
      startNav(best.rt, dest, label, live); NAV.avoid = true; NAV.hits = best.hits;
      say('Rota alterada para evitar zonas de perigo');
    }
  }).catch(function () { $('zwarn').innerHTML = '<div class="zt"><span>Não foi possível calcular o desvio agora.</span></div>'; setTimeout(function () { zoneWarn(null); }, 4000); });
}
function navZoneCheck(along) {
  if (!NAV || !NAV.live || !NAV.hits) return;
  NAV.hits.forEach(function (h, i) {
    if (!NAV.zwarned) NAV.zwarned = {};
    if (!NAV.zwarned[i] && h.along - along < 300 && h.along - along > -50) { NAV.zwarned[i] = 1; toast('Atenção: zona de perigo à frente (' + h.name + ')'); say('Atenção, zona de perigo à frente'); }
  });
}

/* ---------- ponto de encontro do grupo ---------- */
var meet = store.get('cwb.meet', null), meetEta = {}, meetArr = {}, meetBusy = false;
function meetActs(c, title) { return inGroup() ? [{ label: 'Marcar encontro aqui', fn: function () { setMeet(c, title); } }] : []; }
function setMeet(c, title) {
  if (!inGroup()) { toast('Entre em um grupo para marcar um encontro'); return; }
  if (meet && meet.id) pushDelete(meet);
  meet = { id: 'meet-' + uid(), type: 'meet', c: [+c[0].toFixed(6), +c[1].toFixed(6)], title: title || 'Ponto de encontro', author: myId(), shared: true, assignees: ['all'], at: Date.now(), updated: Date.now() };
  meetEta = {}; meetArr = {}; if (me && dist(me, meet.c) < 60) meetArr[myId() || 'eu'] = 1;
  store.set('cwb.meet', meet); pushTask(meet); renderMeet(); showMeet(); meetTick(true);
  toast('Ponto de encontro enviado ao grupo');
}
function endMeet() {
  if (meet) pushDelete(meet);
  meet = null; meetEta = {}; meetArr = {}; store.set('cwb.meet', null); renderMeet(); hideCard();
  if (panelOpen() && ptab === 'grupo') renderGroup();
  toast('Encontro encerrado');
}
function meetSync(r) {
  if (r.deleted) { if (meet && meet.id === r.id) { meet = null; store.set('cwb.meet', null); renderMeet(); if (cardCtx && cardCtx.meet) hideCard(); } return r.id.indexOf('meet-') === 0; }
  if (!r.data || r.data.type !== 'meet') return false;
  if (!meet || meet.id !== r.id ? (r.data.at || 0) >= ((meet && meet.at) || 0) : (meet.updated || 0) <= r.updated) {
    var isNew = !meet || meet.id !== r.id;
    meet = r.data; meet.updated = r.updated; meet.shared = true; store.set('cwb.meet', meet); renderMeet();
    if (isNew) { meetEta = {}; meetArr = {}; if (me && dist(me, meet.c) < 60) meetArr[myId() || 'eu'] = 1; if (meet.author !== myId() && lastSync) toast((memberName(meet.author) || 'Alguém') + ' marcou um encontro: ' + meet.title); }
  }
  return true;
}
function renderMeet() {
  if (!map || !map.getSource('meet')) return;
  map.getSource('meet').setData({ type: 'FeatureCollection', features: meet ? [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: meet.c } }] : [] });
}
function meetPeople() {
  var out = [];
  if (me) out.push({ id: myId() || 'eu', name: 'Você', c: me, color: '#e8458f' });
  if (inGroup()) G.group.members.forEach(function (m) { if (m.id !== myId() && m.loc && Date.now() - m.loc.ts < 30 * 60000) out.push({ id: m.id, name: m.name, c: [m.loc.lon, m.loc.lat], color: m.color }); });
  return out;
}
function meetTick(force) {
  if (!meet || meetBusy) return;
  var ppl = meetPeople(), todo = ppl.filter(function (p) {
    var e = meetEta[p.id];
    if (dist(p.c, meet.c) < 60) { if (!meetArr[p.id]) { meetArr[p.id] = 1; if (p.name !== 'Você') toast(p.name + ' chegou ao ponto de encontro'); else banner('Você chegou', meet.title, 'Ponto de encontro'); } return false; }
    return force || !e || Date.now() - e.t > 90000 || dist(e.from, p.c) > 80;
  });
  if (!todo.length) { if (cardCtx && cardCtx.meet) showMeet(true); return; }
  meetBusy = true;
  todo.reduce(function (pr, p) {
    return pr.then(function () {
      return fetch('https://router.project-osrm.org/route/v1/driving/' + p.c[0] + ',' + p.c[1] + ';' + meet.c[0] + ',' + meet.c[1] + '?overview=false')
        .then(function (r) { return r.json(); }).then(function (j) { var rt = j.routes && j.routes[0]; if (rt) meetEta[p.id] = { d: rt.distance, s: rt.duration, t: Date.now(), from: p.c.slice() }; }).catch(function () {});
    });
  }, Promise.resolve()).then(function () { meetBusy = false; if (cardCtx && cardCtx.meet) showMeet(true); if (panelOpen() && ptab === 'grupo') renderGroup(); });
}
function meetRows() {
  return meetPeople().map(function (p) {
    if (dist(p.c, meet.c) < 60) return [p.name, 'Chegou', 'okc'];
    var e = meetEta[p.id];
    return [p.name, e ? fmtDist(e.d) + ' · ' + fmtTime(e.s) : fmtDist(dist(p.c, meet.c)) + ' em linha reta'];
  });
}
function showMeet(refresh) {
  if (!meet) return;
  if (refresh && !(cardCtx && cardCtx.meet && openSheet === 'card')) return;
  var who = meet.author === myId() ? 'Você' : (memberName(meet.author) || 'Alguém do grupo');
  var rows = meetRows(); if (!rows.length) rows = [['Grupo', 'Aguardando a localização das pessoas']];
  showCard({ meet: true, sel: { c: meet.c, pin: true }, icon: 'ic|ffffff|e8458f|flag|0', title: meet.title, sub: 'Ponto de encontro · marcado por ' + who, color: '#e8458f', avBg: '#ffffff',
    rows: rows.concat([['Marcado', ago(meet.at)]]),
    actions: [{ label: 'Iniciar trajeto', primary: true, fn: function () { routeTo(meet.c, meet.title); } }, { label: 'Encerrar encontro', danger: true, fn: endMeet }] });
  if (!refresh) meetTick();
}
function meetBlock() {
  var b = $('grpbody'); if (!b) return;
  var d = document.createElement('div'); d.className = 'meetb';
  if (meet) {
    d.innerHTML = '<h3 class="h">Ponto de encontro</h3><button class="prow" id="gmeet"><img src="' + iconURL('ic|ffffff|e8458f|flag|0') + '" alt=""><span class="pt">' + esc(meet.title) + '<small>' +
      esc(meetRows().map(function (r) { return r[0] + ': ' + r[1]; }).join(' · ') || 'Aguardando localização') + '</small></span>' + CHEV + '</button>' +
      '<button class="btn" id="gmeetend" style="width:100%">Encerrar encontro</button>';
  } else {
    d.innerHTML = '<h3 class="h">Ponto de encontro</h3><p class="info">Marque um lugar para se encontrar. Cada pessoa do grupo vê o tempo que falta para todos chegarem. Para escolher um lugar no mapa, toque nele e use "Marcar encontro aqui".</p>' +
      '<button class="btn p" id="gmeetme" style="width:100%">Marcar na minha localização</button>';
  }
  b.insertBefore(d, b.firstChild.nextSibling);
  var x = $('gmeet'); if (x) x.onclick = function () { if (window.innerWidth < 760) closePanel(); map.flyTo({ center: meet.c, zoom: Math.max(map.getZoom(), 15) }); showMeet(); };
  x = $('gmeetend'); if (x) x.onclick = endMeet;
  x = $('gmeetme'); if (x) x.onclick = function () { if (!me) { toast('Ative a localização e tente de novo'); startLocate(false); return; } if (window.innerWidth < 760) closePanel(); setMeet(me, 'Onde estou agora'); };
}

/* ---------- colecionáveis (3D, escondidos até serem achados a 15 m) ---------- */
var COL = { total: null, items: [], next: 0, lastPt: null, busy: false };
try { var _c = JSON.parse(localStorage.getItem('vm.col') || 'null'); if (_c) { COL.total = _c.total; COL.items = _c.items || []; } } catch (e) {}
function colSave() { try { localStorage.setItem('vm.col', JSON.stringify({ total: COL.total, items: COL.items })); } catch (e) {} }
function colInit() {
  if (!AUTH.token || !API) return;
  authFetch('/col').then(function (j) { COL.total = j.total; COL.items = j.items || []; colSave(); if (panelOpen() && ptab === 'colecao') renderPanel(); if (me) colCheck(me, rawAcc, true); }).catch(function () {});
}
function colCheck(c, acc, force) {
  if (!AUTH.token || !API || COL.busy || !c || acc > 30) return;
  if (!force && COL.lastPt && dist(COL.lastPt, c) < Math.max(4, COL.next)) return;
  COL.busy = true; COL.lastPt = c.slice();
  authFetch('/col/check', { lat: c[1], lon: c[0], acc: acc }).then(function (j) {
    COL.next = j.next || 0; if (j.total != null) COL.total = j.total;
    if (j.found && j.found.length) {
      j.found.forEach(function (it) { if (!COL.items.some(function (x) { return x.id === it.id; })) COL.items.unshift(it); });
      colSave(); colShow(j.found[0], true);
      if (panelOpen() && ptab === 'colecao') renderPanel();
    }
  }).catch(function () {}).then(function () { COL.busy = false; });
}
function colHTML() {
  var got = COL.items.length, tot = COL.total || 0, pct = tot ? Math.round(100 * got / tot) : 0;
  var h = '<div class="colhead"><b>' + got + '</b><span>de ' + (tot || '?') + ' colecionáveis encontrados</span>' + bar(pct) + '</div>';
  if (!AUTH.token) return h + '<p class="info">Entre na sua conta para colecionar.</p>';
  if (!got) return h + '<p class="info">Os colecionáveis estão escondidos pelas cidades: em pontos turísticos, restaurantes famosos, obras de arte de rua e lugares por onde passaram pessoas conhecidas. Chegue a até 15 m de um deles para guardá-lo. Eles só aparecem aqui depois de encontrados.</p>';
  h += '<p class="info">Toque em um item para vê-lo em 3D.</p><div class="colgrid">';
  COL.items.forEach(function (it, i) {
    h += '<button class="colit" data-col="' + i + '"><span class="th" data-thumb="' + esc(it.id) + '" style="background:linear-gradient(160deg,' + esc(it.col[0]) + ',' + esc(it.col[1]) + ')"></span><b>' + esc(it.n) + '</b><small>' + esc(it.pl) + '</small></button>';
  });
  h += '</div>';
  setTimeout(colThumbs, 30);
  return h;
}

/* three.js sob demanda */
var THREE_URL = 'https://unpkg.com/three@0.149.0/build/three.min.js', threeP = null;
function needThree() {
  if (window.THREE) return Promise.resolve(window.THREE);
  if (!threeP) threeP = new Promise(function (res, rej) { var s = document.createElement('script'); s.src = THREE_URL; s.onload = function () { res(window.THREE); }; s.onerror = function () { threeP = null; rej(new Error('three')); }; document.head.appendChild(s); });
  return threeP;
}
var glyphCache = {};
function glyphImg(g, color) {
  var k = g + color; if (glyphCache[k]) return glyphCache[k];
  var im = new Image(); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 24 24"><g fill="' + color + '" stroke="none">' + (GL[g] || GL.star || '').replace(/#000/g, color) + '</g></svg>');
  glyphCache[k] = im; return im;
}
function canvasTex(w, h, draw) {
  var cv = document.createElement('canvas'); cv.width = w; cv.height = h; var x = cv.getContext('2d');
  var t = new THREE.CanvasTexture(cv); t.anisotropy = 4; if (THREE.sRGBEncoding) t.encoding = THREE.sRGBEncoding;
  var paint = function () { x.clearRect(0, 0, w, h); draw(x, w, h); t.needsUpdate = true; };
  paint(); setTimeout(paint, 120); setTimeout(paint, 600);
  return t;
}
var ART = {}, ARTIMG = {};
function b64u8(s) { return Uint8Array.from(atob(s), function (c) { return c.charCodeAt(0); }); }
function preloadArt(it) {
  if (!it || !it.art || !window.crypto || !crypto.subtle) return Promise.resolve(null);
  if (ARTIMG[it.id]) return Promise.resolve(ARTIMG[it.id]);
  if (ART[it.id]) return ART[it.id];
  ART[it.id] = fetch(it.art.u).then(function (r) { if (!r.ok) throw new Error('arte'); return r.arrayBuffer(); }).then(function (buf) {
    return crypto.subtle.importKey('raw', b64u8(it.art.k), 'AES-GCM', false, ['decrypt']).then(function (k) { return crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64u8(it.art.iv) }, k, buf); });
  }).then(function (plain) {
    return new Promise(function (res, rej) { var im = new Image(); im.onload = function () { ARTIMG[it.id] = im; res(im); }; im.onerror = rej; im.src = URL.createObjectURL(new Blob([plain], { type: it.art.t || 'image/jpeg' })); });
  }).catch(function () { delete ART[it.id]; return null; });
  return ART[it.id];
}
function paperSheet(G, im) {
  var H = 2.4, W = H * im.width / im.height, geo = new THREE.PlaneGeometry(W, H, 48, 24), pos = geo.attributes.position;
  for (var i = 0; i < pos.count; i++) {
    var x = pos.getX(i) / (W / 2), y = pos.getY(i) / (H / 2);
    var z = -0.16 * x * x + 0.035 * Math.sin(y * 2.2 + 0.4);
    var c = Math.max(0, x - y - 1.25); z += 0.55 * c * c;
    pos.setZ(i, z);
  }
  geo.computeVertexNormals();
  var t = new THREE.Texture(im); t.anisotropy = 8; if (THREE.sRGBEncoding) t.encoding = THREE.sRGBEncoding; t.needsUpdate = true;
  G.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: t, roughness: 0.82, metalness: 0, side: THREE.FrontSide })));
  G.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#f3efe6', roughness: 0.95, metalness: 0, side: THREE.BackSide })));
}
function stickerSheet(G, im) {
  var H = 2.3, W = H * im.width / im.height, geo = new THREE.PlaneGeometry(W, H, 40, 40), pos = geo.attributes.position;
  for (var i = 0; i < pos.count; i++) {
    var x = pos.getX(i) / (W / 2), y = pos.getY(i) / (H / 2), c = Math.max(0, x + y - 1.15);
    pos.setZ(i, 0.42 * c * c - 0.03 * x * x);
  }
  geo.computeVertexNormals();
  var t = new THREE.Texture(im); t.anisotropy = 8; if (THREE.sRGBEncoding) t.encoding = THREE.sRGBEncoding; t.needsUpdate = true;
  var cv = document.createElement('canvas'); cv.width = im.width; cv.height = im.height; var x2 = cv.getContext('2d');
  x2.drawImage(im, 0, 0); x2.globalCompositeOperation = 'source-in'; x2.fillStyle = '#f7f5f0'; x2.fillRect(0, 0, cv.width, cv.height);
  var tb = new THREE.CanvasTexture(cv);
  var front = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.4, roughness: 0.35, metalness: 0.05, side: THREE.FrontSide }));
  var back = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tb, transparent: true, alphaTest: 0.4, roughness: 0.9, side: THREE.BackSide }));
  front.position.z = 0.006; back.position.z = -0.006; G.add(front); G.add(back);
}
var CAP_ROT = Math.PI / 2;
function capTex(t) { t.center.set(0.5, 0.5); t.rotation = CAP_ROT; return t; }
function sunsetBg(x, w, h, it, ang) {
  var g = x.createLinearGradient(0, 0, ang ? w : 0, h); g.addColorStop(0, it.col[0]); g.addColorStop(1, it.col[1]); x.fillStyle = g; x.fillRect(0, 0, w, h);
}
function fitText(x, t, max, size, weight) { var s = size; do { x.font = (weight || '800') + ' ' + s + 'px Oswald, "Arial Narrow", Arial, sans-serif'; s -= 2; } while (x.measureText(t).width > max && s > 10); }
function lum(hex) { var c = hex.replace('#', ''); if (c.length === 3) c = c.split('').map(function (q) { return q + q; }).join(''); var n = parseInt(c, 16); return (0.299 * (n >> 16) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255; }
function ink(it) { return lum(it.col[0]) > 0.62 ? '#1c2433' : '#ffffff'; }
function artTex(it, w, h, opt) {
  opt = opt || {};
  return canvasTex(w, h, function (x) {
    sunsetBg(x, w, h, it, true);
    if (opt.border !== false) { x.strokeStyle = 'rgba(255,255,255,.85)'; x.lineWidth = w * 0.03; x.strokeRect(w * 0.04, h * 0.04, w * 0.92, h * 0.92); }
    var gs = Math.min(w, h) * (opt.gs || 0.5), im = glyphImg(it.g, ink(it));
    if (im.complete && im.naturalWidth) x.drawImage(im, (w - gs) / 2, h * (opt.gy || 0.18), gs, gs);
    x.fillStyle = ink(it); x.textAlign = 'center';
    if (opt.title !== false) { fitText(x, (opt.title || it.n).toUpperCase(), w * 0.84, Math.round(h * 0.085)); x.fillText((opt.title || it.n).toUpperCase(), w / 2, h * 0.8); }
    if (opt.sub !== false) { x.font = '600 ' + Math.round(h * 0.045) + 'px Barlow, Arial, sans-serif'; x.globalAlpha = 0.85; x.fillText(opt.sub || it.pl, w / 2, h * 0.88); x.globalAlpha = 1; }
  });
}
function backTex(w, h) {
  return canvasTex(w, h, function (x) {
    x.fillStyle = '#141a2b'; x.fillRect(0, 0, w, h);
    var g = x.createLinearGradient(0, h * 0.3, 0, h * 0.7); g.addColorStop(0, '#ff2a8a'); g.addColorStop(0.6, '#ff7a3d'); g.addColorStop(1, '#ffc93a');
    x.fillStyle = g; x.textAlign = 'center'; fitText(x, 'VICE', w * 0.7, Math.round(h * 0.2), '900'); x.fillText('VICE', w / 2, h * 0.48); x.fillText('MAPS', w / 2, h * 0.68);
  });
}
var M = {};
function mat(c, o) { return new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.55, metalness: 0.05 }, o || {})); }
function texMat(t, o) { return new THREE.MeshStandardMaterial(Object.assign({ map: t, roughness: 0.6, metalness: 0 }, o || {})); }
function box(w, h, d, mats) { return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats); }
function cyl(rt, rb, h, m, seg, open) { return new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg || 48, 1, !!open), m); }
function at(o, x, y, z) { o.position.set(x || 0, y || 0, z || 0); return o; }
function pedestal(it, G) {
  var base = cyl(0.95, 1.05, 0.28, mat('#1d2233', { roughness: 0.35, metalness: 0.3 })); at(base, 0, -0.98, 0); G.add(base);
  var ring = cyl(0.97, 0.97, 0.05, mat(it.col[0], { metalness: 0.6, roughness: 0.3 })); at(ring, 0, -0.83, 0); G.add(ring);
  var plate = box(0.9, 0.16, 0.02, texMat(canvasTex(512, 92, function (x, w, h) { x.fillStyle = '#c9a646'; x.fillRect(0, 0, w, h); x.fillStyle = '#2a2010'; x.textAlign = 'center'; fitText(x, it.n.toUpperCase(), w * 0.92, 44); x.fillText(it.n.toUpperCase(), w / 2, h * 0.66); }), { metalness: 0.5, roughness: 0.35 }));
  at(plate, 0, -0.98, 1.02); G.add(plate);
}
function shapeMesh(pts, depth, m) {
  var s = new THREE.Shape(); pts.forEach(function (p, i) { if (i) s.lineTo(p[0], p[1]); else s.moveTo(p[0], p[1]); });
  return new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: depth, bevelEnabled: false }), m);
}
function buildModel(it) {
  var G = new THREE.Group(), m = it.m, c0 = it.col[0], c1 = it.col[1];
  var side = mat('#f4f1ea'), back = texMat(backTex(512, 512));
  if (m === 'sticker' && ARTIMG[it.id]) {
    stickerSheet(G, ARTIMG[it.id]);
  } else if (m === 'sticker' || m === 'coaster') {
    var thick = m === 'coaster' ? 0.07 : 0.025;
    var top = texMat(capTex(canvasTex(512, 512, function (x, w, h) {
      x.fillStyle = m === 'coaster' ? '#f4e9cf' : '#ffffff'; x.beginPath(); x.arc(w / 2, h / 2, w / 2, 0, 7); x.fill();
      x.save(); x.beginPath(); x.arc(w / 2, h / 2, w * 0.44, 0, 7); x.clip(); sunsetBg(x, w, h, it, true);
      var im = glyphImg(it.g, ink(it)); if (im.complete && im.naturalWidth) x.drawImage(im, w * 0.3, h * 0.16, w * 0.4, w * 0.4);
      x.fillStyle = ink(it); x.textAlign = 'center'; fitText(x, it.n.toUpperCase(), w * 0.7, 46); x.fillText(it.n.toUpperCase(), w / 2, h * 0.72);
      x.font = '600 26px Barlow, Arial'; x.fillText(it.pl, w / 2, h * 0.8); x.restore();
      if (m === 'coaster') { x.strokeStyle = '#9c2a2a'; x.lineWidth = 8; x.beginPath(); x.arc(w / 2, h / 2, w * 0.47, 0, 7); x.stroke(); }
    })), { transparent: true });
    var d = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, thick, 96), [mat(m === 'coaster' ? '#e6d3a8' : '#ffffff'), top, m === 'coaster' ? mat('#e6d3a8') : back]);
    d.rotation.x = Math.PI / 2; G.add(d);
  } else if (m === 'poster' && ARTIMG[it.id]) {
    paperSheet(G, ARTIMG[it.id]);
  } else if (m === 'card' || m === 'poster' || m === 'postcard' || m === 'ticket') {
    var W = m === 'card' ? 1.4 : m === 'poster' ? 1.5 : 2.2, H = m === 'card' ? 2 : m === 'poster' ? 2.1 : m === 'postcard' ? 1.45 : 1.0;
    var front;
    if (m === 'postcard') front = artTex(it, 1024, 676, { gs: 0.42, gy: 0.12, title: 'Saudações de ' + it.pl, sub: it.ci });
    else if (m === 'ticket') front = canvasTex(1024, 466, function (x, w, h) {
      sunsetBg(x, w, h, it, true); x.fillStyle = 'rgba(0,0,0,.18)'; x.fillRect(w * 0.72, 0, w * 0.28, h);
      x.setLineDash([12, 12]); x.strokeStyle = 'rgba(255,255,255,.8)'; x.lineWidth = 5; x.beginPath(); x.moveTo(w * 0.72, 0); x.lineTo(w * 0.72, h); x.stroke(); x.setLineDash([]);
      var im = glyphImg(it.g, ink(it)); if (im.complete && im.naturalWidth) x.drawImage(im, w * 0.77, h * 0.22, w * 0.18, w * 0.18);
      x.fillStyle = ink(it); x.textAlign = 'left'; fitText(x, it.n.toUpperCase(), w * 0.62, 70); x.fillText(it.n.toUpperCase(), w * 0.05, h * 0.38);
      x.font = '600 34px Barlow, Arial'; x.fillText(it.pl, w * 0.05, h * 0.55); x.fillText(it.ci + ' · ViceMaps', w * 0.05, h * 0.68);
      for (var i = 0; i < 26; i++) x.fillRect(w * 0.05 + i * 14, h * 0.78, (i % 3) ? 5 : 9, h * 0.12);
    });
    else front = artTex(it, m === 'poster' ? 744 : 700, m === 'poster' ? 1040 : 1000, { gs: 0.6, gy: 0.14 });
    var bk = m === 'postcard' ? texMat(canvasTex(1024, 676, function (x, w, h) { x.fillStyle = '#f6f1e4'; x.fillRect(0, 0, w, h); x.strokeStyle = '#b8ad97'; x.lineWidth = 3; x.beginPath(); x.moveTo(w / 2, h * 0.1); x.lineTo(w / 2, h * 0.9); x.stroke(); for (var i = 0; i < 4; i++) { x.beginPath(); x.moveTo(w * 0.56, h * (0.45 + i * 0.12)); x.lineTo(w * 0.94, h * (0.45 + i * 0.12)); x.stroke(); } x.fillStyle = it.col[0]; x.fillRect(w * 0.8, h * 0.08, w * 0.13, h * 0.24); x.fillStyle = '#5a5141'; x.font = 'italic 30px Georgia, serif'; x.fillText('Lembrança de ' + it.ci, w * 0.06, h * 0.2); })) : back;
    var card = box(W, H, m === 'poster' ? 0.015 : 0.03, [side, side, side, side, texMat(front), bk]);
    G.add(card);
    if (m === 'poster') { var pin = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 12), mat('#e0313b', { metalness: 0.3 })); at(pin, 0, H / 2 - 0.1, 0.03); G.add(pin); }
  } else if (m === 'frame') {
    var fr = mat('#6b4423', { roughness: 0.45 }); var ins = texMat(artTex(it, 640, 800, { gs: 0.55, gy: 0.14 }));
    [[0, 1.05, 1.8, 0.16], [0, -1.05, 1.8, 0.16], [-0.82, 0, 0.16, 2.26], [0.82, 0, 0.16, 2.26]].forEach(function (b) { G.add(at(box(b[2], b[3], 0.16, fr), b[0], b[1], 0)); });
    G.add(at(box(1.5, 1.95, 0.04, [side, side, side, side, ins, mat('#3a2a18')]), 0, 0, -0.03));
    var glass = box(1.5, 1.95, 0.01, mat('#ffffff', { transparent: true, opacity: 0.12, roughness: 0.05, metalness: 0.2 })); G.add(at(glass, 0, 0, 0.04));
    var leg = box(0.12, 1.3, 0.05, fr); leg.rotation.x = -0.35; G.add(at(leg, 0, -0.45, -0.3));
  } else if (m === 'book') {
    var cover = texMat(artTex(it, 640, 860, { gs: 0.5, gy: 0.12 })), spine = texMat(canvasTex(160, 860, function (x, w, h) { x.fillStyle = it.col[1]; x.fillRect(0, 0, w, h); x.save(); x.translate(w / 2, h / 2); x.rotate(Math.PI / 2); x.fillStyle = ink({ col: [it.col[1]] }); x.textAlign = 'center'; fitText(x, it.n.toUpperCase(), h * 0.8, 64); x.fillText(it.n.toUpperCase(), 0, 22); x.restore(); }));
    var pages = texMat(canvasTex(64, 64, function (x, w, h) { x.fillStyle = '#f3ecd8'; x.fillRect(0, 0, w, h); x.fillStyle = '#d8ceb4'; for (var i = 0; i < h; i += 4) x.fillRect(0, i, w, 1); }));
    G.add(box(1.5, 2, 0.42, [pages, spine, pages, pages, cover, mat(it.col[1])]));
  } else if (m === 'vinyl') {
    var sleeve = box(2, 2, 0.04, [side, side, side, side, texMat(artTex(it, 800, 800, { gs: 0.5, gy: 0.14 })), back]); at(sleeve, -0.35, 0, -0.05); G.add(sleeve);
    var rec = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.02, 96), [mat('#111111'), texMat(capTex(canvasTex(512, 512, function (x, w, h) {
      x.fillStyle = '#0b0b0b'; x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(255,255,255,.08)'; x.lineWidth = 1.5; for (var r = w * 0.18; r < w / 2; r += 4) { x.beginPath(); x.arc(w / 2, h / 2, r, 0, 7); x.stroke(); }
      x.fillStyle = it.col[0]; x.beginPath(); x.arc(w / 2, h / 2, w * 0.17, 0, 7); x.fill(); x.fillStyle = '#000'; x.beginPath(); x.arc(w / 2, h / 2, 6, 0, 7); x.fill();
      x.fillStyle = ink(it); x.textAlign = 'center'; x.font = '800 22px Oswald, Arial'; x.fillText('VICEMAPS', w / 2, h / 2 - 22); x.font = '600 18px Barlow'; x.fillText('1993', w / 2, h / 2 + 34);
    })), { roughness: 0.25, metalness: 0.2 }), mat('#111111')]);
    rec.rotation.x = Math.PI / 2; at(rec, 0.45, 0, 0.02); G.add(rec);
  } else if (m === 'medal') {
    var gold = mat('#d4af37', { metalness: 0.85, roughness: 0.25 });
    var face = texMat(capTex(canvasTex(512, 512, function (x, w, h) { var g = x.createRadialGradient(w * 0.4, h * 0.35, 10, w / 2, h / 2, w / 2); g.addColorStop(0, '#fff2b0'); g.addColorStop(1, '#b8902a'); x.fillStyle = g; x.fillRect(0, 0, w, h); var im = glyphImg(it.g, '#6b4f12'); if (im.complete && im.naturalWidth) x.drawImage(im, w * 0.28, h * 0.2, w * 0.44, w * 0.44); x.fillStyle = '#6b4f12'; x.textAlign = 'center'; fitText(x, it.pl.toUpperCase(), w * 0.7, 34); x.fillText(it.pl.toUpperCase(), w / 2, h * 0.78); })), { metalness: 0.7, roughness: 0.3 });
    var md = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.08, 96), [gold, face, gold]); md.rotation.x = Math.PI / 2; at(md, 0, -0.35, 0); G.add(md);
    var rim = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.05, 16, 96), gold); at(rim, 0, -0.35, 0); G.add(rim);
    [[-0.28, 0.5, 0.35, c0], [0.28, 0.5, -0.35, c1]].forEach(function (r) { var rb = box(0.36, 1.1, 0.02, mat(r[3], { roughness: 0.8 })); rb.rotation.z = r[2]; at(rb, r[0], r[1], -0.02); G.add(rb); });
  } else if (m === 'keychain') {
    var steel = mat('#c9ced6', { metalness: 0.9, roughness: 0.25 });
    G.add(at(new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.04, 16, 64), steel), 0, 1.05, 0));
    var lk = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.03, 12, 32), steel); lk.rotation.y = Math.PI / 2; G.add(at(lk, 0, 0.68, 0));
    var cf = texMat(capTex(canvasTex(512, 512, function (x, w, h) { x.fillStyle = '#fbf6e8'; x.fillRect(0, 0, w, h); x.strokeStyle = '#1c2433'; x.lineWidth = 10; x.beginPath(); x.arc(w / 2, h / 2, w * 0.45, 0, 7); x.stroke(); x.fillStyle = '#1c2433'; for (var i = 0; i < 12; i++) { var a = i * Math.PI / 6; x.fillRect(w / 2 + Math.cos(a) * w * 0.38 - 6, h / 2 + Math.sin(a) * h * 0.38 - 6, 12, 12); } x.lineWidth = 14; x.lineCap = 'round'; x.beginPath(); x.moveTo(w / 2, h / 2); x.lineTo(w / 2, h * 0.22); x.stroke(); x.lineWidth = 10; x.beginPath(); x.moveTo(w / 2, h / 2); x.lineTo(w * 0.7, h * 0.58); x.stroke(); x.fillStyle = '#c0392b'; x.font = '800 30px Oswald, Arial'; x.textAlign = 'center'; x.fillText('24 HORAS', w / 2, h * 0.75); })));
    var ck = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.14, 64), [mat(c0, { metalness: 0.6, roughness: 0.3 }), cf, mat(c0, { metalness: 0.6 })]); ck.rotation.x = Math.PI / 2; at(ck, 0, 0, 0); G.add(ck);
  } else if (m === 'pennant') {
    var pts = [[0, 0.7], [2.2, 0], [0, -0.7]], sh = new THREE.Shape(); sh.moveTo(0, 0.7); sh.lineTo(2.2, 0); sh.lineTo(0, -0.7); sh.lineTo(0, 0.7);
    var pg = new THREE.ShapeGeometry(sh), uv = pg.attributes.uv, pos = pg.attributes.position;
    for (var i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / 2.2, (pos.getY(i) + 0.7) / 1.4);
    var pt = canvasTex(1024, 512, function (x, w, h) { for (var i = 0; i < 10; i++) { x.fillStyle = i % 2 ? c1 : c0; x.fillRect(i * w / 10, 0, w / 10, h); } x.fillStyle = 'rgba(0,0,0,.55)'; x.fillRect(0, h * 0.36, w, h * 0.28); x.fillStyle = '#fff'; x.font = '900 120px Oswald, Arial'; x.fillText('TIGRE', w * 0.08, h * 0.6); });
    var pen = new THREE.Mesh(pg, texMat(pt, { side: THREE.DoubleSide })); at(pen, -1, 0.2, 0); G.add(pen);
    G.add(at(cyl(0.04, 0.04, 2.6, mat('#7a5a3a')), -1.02, -0.1, 0));
  } else if (m === 'mug' || m === 'teacup') {
    var tea = m === 'teacup', body = tea ? mat('#ffffff', { roughness: 0.25 }) : mat('#f4ead6', { roughness: 0.4 });
    var prof = tea ? [[0.0, -0.45], [0.45, -0.45], [0.62, -0.25], [0.78, 0.25], [0.8, 0.32], [0.74, 0.32], [0.72, 0.25], [0.56, -0.25], [0.4, -0.38], [0, -0.38]] : [[0, -0.75], [0.62, -0.75], [0.66, 0.7], [0.6, 0.7], [0.56, -0.66], [0, -0.66]];
    var lathe = new THREE.Mesh(new THREE.LatheGeometry(prof.map(function (p) { return new THREE.Vector2(p[0], p[1]); }), 64), body); G.add(lathe);
    var band = cyl(tea ? 0.785 : 0.665, tea ? 0.775 : 0.655, tea ? 0.06 : 0.5, texMat(canvasTex(1024, 256, function (x, w, h) { x.fillStyle = tea ? '#ffffff' : '#f4ead6'; x.fillRect(0, 0, w, h); x.fillStyle = c1; if (tea) { x.fillRect(0, 0, w, h); } else { x.fillRect(0, h * 0.05, w, h * 0.12); x.fillRect(0, h * 0.83, w, h * 0.12); x.textAlign = 'center'; x.font = '900 110px Oswald, Arial'; x.fillText('CHOPE', w * 0.25, h * 0.62); x.fillText('CHOPE', w * 0.75, h * 0.62); } }), { roughness: 0.35 }), 64, true);
    at(band, 0, tea ? 0.27 : 0, 0); G.add(band);
    var hd = new THREE.Mesh(new THREE.TorusGeometry(tea ? 0.22 : 0.36, tea ? 0.05 : 0.08, 16, 48, Math.PI * 1.2), body); hd.rotation.z = -Math.PI * 0.6; at(hd, tea ? 0.74 : 0.66, tea ? 0.02 : 0, 0); G.add(hd);
    if (tea) { var sauc = new THREE.Mesh(new THREE.LatheGeometry([[0, -0.52], [1.15, -0.5], [1.25, -0.42], [1.18, -0.42], [0.4, -0.47], [0, -0.47]].map(function (p) { return new THREE.Vector2(p[0], p[1]); }), 64), body); G.add(sauc); G.add(at(new THREE.Mesh(new THREE.TorusGeometry(1.08, 0.02, 8, 96), mat(c1)), 0, -0.44, 0)).children[G.children.length - 1].rotation.x = Math.PI / 2; }
    else { G.add(at(cyl(0.58, 0.58, 0.04, mat('#d98b1f', { roughness: 0.2 })), 0, 0.5, 0)); var foam = new THREE.Mesh(new THREE.SphereGeometry(0.6, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat('#fffaf0', { roughness: 0.9 })); foam.scale.y = 0.35; at(foam, 0, 0.62, 0); G.add(foam); }
  } else {
    pedestal(it, G);
    var F = new THREE.Group(); G.add(F); F.position.y = -0.83;
    if (m === 'greenhouse') {
      var glassM = mat('#bfeee4', { transparent: true, opacity: 0.45, roughness: 0.05, metalness: 0.3 }), wire = new THREE.MeshBasicMaterial({ color: '#ffffff', wireframe: true });
      var vault = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 1.5, 24, 6, true, 0, Math.PI), glassM); vault.rotation.z = Math.PI / 2; vault.rotation.y = 0; at(vault, 0, 0.35, 0); F.add(vault);
      var vw = vault.clone(); vw.material = wire; F.add(vw);
      F.add(at(box(1.5, 0.35, 0.7, glassM), 0, 0.18, 0)); F.add(at(box(1.5, 0.35, 0.7, wire), 0, 0.18, 0));
      var dome = new THREE.Mesh(new THREE.SphereGeometry(0.42, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), glassM); at(dome, 0, 0.55, 0); F.add(dome); var dw = dome.clone(); dw.material = wire; F.add(dw);
      F.add(at(cyl(0.42, 0.42, 0.25, glassM, 24, true), 0, 0.45, 0)); F.add(at(cyl(0.03, 0.06, 0.25, mat('#ffffff')), 0, 1.05, 0));
    } else if (m === 'wiredome') {
      F.add(at(cyl(0.9, 0.9, 0.04, mat('#3d7fb0', { roughness: 0.2 })), 0, 0.03, 0));
      var steelW = new THREE.MeshBasicMaterial({ color: '#e8eef5', wireframe: true });
      F.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.62, 0.65, 18, 4, true), steelW), 0, 0.38, 0));
      F.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.56, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), steelW), 0, 0.7, 0));
      F.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.55, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat('#dff3ff', { transparent: true, opacity: 0.25 })), 0, 0.7, 0));
      var bridge = box(0.18, 0.03, 0.5, mat('#c9ced6', { metalness: 0.6 })); F.add(at(bridge, 0, 0.08, 0.75));
    } else if (m === 'tower') {
      F.add(at(cyl(0.12, 0.2, 1.4, mat('#e9edf3')), 0, 0.7, 0));
      F.add(at(cyl(0.32, 0.32, 0.18, mat('#9fd3ff', { transparent: true, opacity: 0.7, roughness: 0.1, metalness: 0.4 })), 0, 1.15, 0));
      F.add(at(cyl(0.34, 0.34, 0.04, mat(c1)), 0, 1.26, 0)); F.add(at(cyl(0.34, 0.34, 0.04, mat(c1)), 0, 1.04, 0));
      F.add(at(cyl(0.02, 0.04, 0.5, mat('#c0392b')), 0, 1.52, 0));
    } else if (m === 'capybara') {
      var fur = mat('#9a6a3a', { roughness: 0.95 }), dark = mat('#2a1a0e');
      var body2 = new THREE.Mesh(new THREE.SphereGeometry(0.5, 32, 20), fur); body2.scale.set(1.35, 0.85, 0.85); at(body2, 0, 0.55, 0); F.add(body2);
      var head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.42, 0.42), fur); at(head, 0.72, 0.72, 0); F.add(head);
      var snout = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.34, 0.38), mat('#8a5c30', { roughness: 0.95 })); at(snout, 1.0, 0.66, 0); F.add(snout);
      F.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), dark), 1.11, 0.72, 0.1)); F.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), dark), 1.11, 0.72, -0.1));
      F.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 8), dark), 0.86, 0.84, 0.2)); F.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 8), dark), 0.86, 0.84, -0.2));
      [[0.6, 0.18], [0.6, -0.18]].forEach(function (e) { var ear = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), fur); ear.scale.z = 0.5; F.add(at(ear, e[0], 0.96, e[1])); });
      [[0.4, 0.22], [0.4, -0.22], [-0.42, 0.22], [-0.42, -0.22]].forEach(function (l) { F.add(at(cyl(0.08, 0.07, 0.3, fur), l[0], 0.15, l[1])); });
    } else if (m === 'egg') {
      var et = canvasTex(1024, 512, function (x, w, h) { x.fillStyle = c0; x.fillRect(0, 0, w, h); var bands = ['#111111', c1, '#ffffff', c1, '#111111']; for (var i = 0; i < 5; i++) { x.fillStyle = bands[i]; x.fillRect(0, h * (0.3 + i * 0.08), w, h * 0.05); }
        x.strokeStyle = c1; x.lineWidth = 10; x.beginPath(); for (var k = 0; k <= 24; k++) x.lineTo(k * w / 24, h * (k % 2 ? 0.12 : 0.24)); x.stroke(); x.beginPath(); for (k = 0; k <= 24; k++) x.lineTo(k * w / 24, h * (k % 2 ? 0.76 : 0.88)); x.stroke();
        x.fillStyle = '#ffffff'; for (k = 0; k < 8; k++) { x.beginPath(); x.arc((k + 0.5) * w / 8, h * 0.5, 14, 0, 7); x.fill(); } });
      var egg = new THREE.Mesh(new THREE.SphereGeometry(0.55, 48, 32), texMat(et, { roughness: 0.25 })); egg.scale.y = 1.32; at(egg, 0, 0.78, 0); F.add(egg);
      F.add(at(cyl(0.3, 0.38, 0.12, mat('#c9a646', { metalness: 0.7, roughness: 0.3 })), 0, 0.06, 0));
    } else if (m === 'lamp') {
      var brass = mat('#c9a646', { metalness: 0.8, roughness: 0.3 });
      F.add(at(cyl(0.38, 0.42, 0.18, brass), 0, 0.1, 0));
      var gl = cyl(0.3, 0.3, 0.6, new THREE.MeshStandardMaterial({ color: '#fff2c0', emissive: '#ffb02e', emissiveIntensity: 1.2, transparent: true, opacity: 0.85 })); at(gl, 0, 0.5, 0); F.add(gl);
      for (var b2 = 0; b2 < 4; b2++) { var bar2 = cyl(0.025, 0.025, 0.62, brass); var a2 = b2 * Math.PI / 2; at(bar2, Math.cos(a2) * 0.31, 0.5, Math.sin(a2) * 0.31); F.add(bar2); }
      F.add(at(cyl(0.12, 0.38, 0.22, brass), 0, 0.9, 0)); var hk = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.03, 12, 32, Math.PI), brass); at(hk, 0, 1.0, 0); F.add(hk);
      var light = new THREE.PointLight('#ffb02e', 1.2, 3); at(light, 0, 0.5, 0); F.add(light);
    } else if (m === 'plate') {
      F.add(at(cyl(0.9, 0.7, 0.08, mat('#ffffff', { roughness: 0.25 })), 0, 0.06, 0));
      F.add(at(new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.02, 8, 64), mat(c1)), 0, 0.1, 0)).children[F.children.length - 1].rotation.x = Math.PI / 2;
      var pol = mat('#e8b43a', { roughness: 0.7 });
      [[0, 0.18, 0, 0.2], [0.1, 0.18, 0.25, -0.3], [-0.15, 0.18, -0.2, 0.6], [0.05, 0.3, 0.05, 1.2], [-0.1, 0.3, 0.12, -0.9]].forEach(function (s) { var st = box(0.8, 0.12, 0.12, pol); st.rotation.y = s[3]; at(st, s[0], s[1], s[2]); F.add(st); });
    } else if (m === 'cake') {
      var tri = [[0, 0], [1.1, -0.35], [1.1, 0.35]];
      var layer = function (y, h, c) { var s2 = shapeMesh(tri, h, mat(c, { roughness: 0.8 })); s2.rotation.x = -Math.PI / 2; at(s2, -0.55, y, 0); F.add(s2); };
      layer(0.02, 0.25, '#e9c58f'); layer(0.27, 0.07, '#ffffff'); layer(0.34, 0.25, '#e9c58f'); layer(0.59, 0.1, c0);
      var cherry = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), mat('#c0392b', { roughness: 0.2 })); at(cherry, 0.35, 0.78, 0); F.add(cherry);
    } else if (m === 'bird') {
      var blue = mat('#2f6bff', { roughness: 0.5 }), blk = mat('#111a3a');
      var br = cyl(0.07, 0.07, 1.4, mat('#6b4423')); br.rotation.z = Math.PI / 2; at(br, 0, 0.25, 0); F.add(br);
      var bd = new THREE.Mesh(new THREE.SphereGeometry(0.32, 24, 16), blue); bd.scale.set(1.3, 0.9, 0.9); at(bd, 0, 0.6, 0); F.add(bd);
      F.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.2, 24, 16), blk), 0.38, 0.85, 0));
      var bk2 = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.2, 12), mat('#222222')); bk2.rotation.z = -Math.PI / 2; at(bk2, 0.64, 0.84, 0); F.add(bk2);
      F.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 8), mat('#ffffff')), 0.5, 0.9, 0.12));
      var tail = box(0.5, 0.06, 0.2, blue); tail.rotation.z = 0.5; at(tail, -0.55, 0.5, 0); F.add(tail);
      var pin2 = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.22, 12), mat('#8a4f2a')); pin2.rotation.z = Math.PI; at(pin2, 0.5, 0.12, 0.05); F.add(pin2);
    } else {
      F.add(at(new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 0), mat(c0, { metalness: 0.5 })), 0, 0.6, 0));
    }
  }
  return G;
}
function setupScene(canvas, it, opts) {
  var r = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true, preserveDrawingBuffer: !!(opts && opts.still) });
  r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); if (THREE.sRGBEncoding) r.outputEncoding = THREE.sRGBEncoding;
  var s = new THREE.Scene(), cam = new THREE.PerspectiveCamera(32, 1, 0.1, 50); cam.position.set(0, 0.35, 6.2); cam.lookAt(0, 0, 0);
  s.add(new THREE.HemisphereLight('#ffe2c4', '#26305a', 0.9));
  var k = new THREE.DirectionalLight('#ffffff', 1.1); k.position.set(3, 4, 5); s.add(k);
  var rim1 = new THREE.DirectionalLight('#ff4f8a', 0.9); rim1.position.set(-4, 1, -3); s.add(rim1);
  var rim2 = new THREE.DirectionalLight('#ff9a3d', 0.6); rim2.position.set(4, -1, -3); s.add(rim2);
  var model = buildModel(it); s.add(model);
  var bb = new THREE.Box3().setFromObject(model), sz = bb.getSize(new THREE.Vector3()), ctr = bb.getCenter(new THREE.Vector3());
  var sc = ((it.m === 'poster' || it.m === 'sticker') && ARTIMG[it.id] ? 2.9 : 2.4) / Math.max(sz.x, sz.y, sz.z * 0.8); model.scale.setScalar(sc); model.position.sub(ctr.multiplyScalar(sc));
  var pivot = new THREE.Group(); s.remove(model); pivot.add(model); s.add(pivot);
  return { r: r, s: s, cam: cam, pivot: pivot };
}
var col3d = null;
function colShow(it, fresh) {
  var o = $('col3d'); if (!o) return;
  o.hidden = false; o.className = fresh ? 'fresh' : '';
  $('c3top').textContent = fresh ? 'Colecionável encontrado' : it.k;
  $('c3name').textContent = it.n; $('c3place').textContent = it.pl + ' · ' + it.ci;
  $('c3story').textContent = it.s;
  $('c3meta').textContent = (fresh ? (COL.items.length + ' de ' + (COL.total || '?') + ' encontrados · ') : '') + (it.ts ? 'Encontrado ' + fmtDay(it.ts) : '') + (it.how === 'qr' ? ' pelo código QR' : '');
  if (fresh) { try { navigator.vibrate && navigator.vibrate([80, 60, 160]); } catch (e) {} }
  $('c3err').textContent = '';
  needThree().then(function () { return preloadArt(it); }).then(function () {
    if (col3d) { col3d.stop = true; col3d.r.dispose(); }
    var cv = $('c3cv'), box2 = cv.parentNode, W = box2.clientWidth, H = box2.clientHeight;
    var S = setupScene(cv, it); S.r.setSize(W, H, false); S.cam.aspect = W / H; S.cam.updateProjectionMatrix();
    col3d = S; var rotY = -0.6, rotX = 0.12, vel = fresh ? 0.12 : 0.012, drag = null, t0 = performance.now();
    S.pivot.scale.setScalar(fresh ? 0.01 : 1);
    var loop = function (t) {
      if (S.stop || o.hidden) { S.r.dispose(); return; }
      if (!drag) { rotY += vel; vel += (0.012 - vel) * 0.03; }
      if (fresh) { var k2 = Math.min(1, (t - t0) / 700); S.pivot.scale.setScalar(0.01 + 0.99 * (1 - Math.pow(1 - k2, 3))); }
      S.pivot.rotation.set(rotX, rotY, 0); S.pivot.position.y = Math.sin(t / 900) * 0.05;
      S.r.render(S.s, S.cam); requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    cv.onpointerdown = function (e) { drag = { x: e.clientX, y: e.clientY, ry: rotY, rx: rotX, t: e.timeStamp }; cv.setPointerCapture(e.pointerId); vel = 0; };
    cv.onpointermove = function (e) { if (!drag) return; rotY = drag.ry + (e.clientX - drag.x) * 0.012; rotX = Math.max(-0.9, Math.min(0.9, drag.rx + (e.clientY - drag.y) * 0.008)); };
    cv.onpointerup = cv.onpointercancel = function (e) { if (!drag) return; var dt = Math.max(16, e.timeStamp - drag.t); vel = Math.max(-0.2, Math.min(0.2, (e.clientX - drag.x) * 0.012 / dt * 16 * 0.3)); drag = null; };
  }).catch(function () { $('c3err').textContent = 'Não foi possível carregar o 3D agora. Verifique a internet.'; });
}
function colHide() { var o = $('col3d'); if (o) o.hidden = true; if (col3d) col3d.stop = true; }
var thumbCache = {}, thumbBusy = false, thumbAgain = false;
function colThumbs() {
  if (thumbBusy) { thumbAgain = true; return; }
  var els = [].slice.call(document.querySelectorAll('[data-thumb]')); if (!els.length) return;
  needThree().then(function () {
    thumbBusy = true;
    var next = function () {
      var el = els.shift();
      if (!el) { thumbBusy = false; if (thumbAgain) { thumbAgain = false; colThumbs(); } return; }
      if (!el.isConnected) { if (!thumbCache[el.getAttribute('data-thumb')]) thumbAgain = true; return next(); }
      var id = el.getAttribute('data-thumb'), it = COL.items.filter(function (x) { return x.id === id; })[0];
      var draw = function (url) { el.style.backgroundImage = 'url(' + url + '),linear-gradient(160deg,' + it.col[0] + ',' + it.col[1] + ')'; el.style.backgroundSize = 'contain,cover'; };
      if (!it) return next();
      if (thumbCache[id]) { draw(thumbCache[id]); return next(); }
      if (it.art && !ARTIMG[id] && !el._artTried) { el._artTried = 1; preloadArt(it).then(function () { els.unshift(el); next(); }); return; }
      try {
        var cv = document.createElement('canvas'), S2 = setupScene(cv, it, { still: true });
        S2.r.setPixelRatio(1); S2.r.setSize(240, 240, false); S2.pivot.rotation.set(0.15, -0.6, 0);
        setTimeout(function () {
          S2.r.render(S2.s, S2.cam); thumbCache[id] = cv.toDataURL('image/png'); draw(thumbCache[id]);
          S2.r.dispose(); try { S2.r.forceContextLoss(); } catch (e) {} next();
        }, 650);
      } catch (e) { next(); }
    };
    next();
  }).catch(function () {});
}

/* ---------- eventos ---------- */
var lpT = null, lpStart = null, longPressed = false;
function bindMap() {
  map.on('click', function (e) {
    if (longPressed) { longPressed = false; return; }
    if (picking()) return;
    $('res').style.display = 'none';
    var p = e.point, box = [[p.x - 10, p.y - 18], [p.x + 10, p.y + 4]];
    var t = map.queryRenderedFeatures(box, { layers: ['tasks'] })[0]; if (t) return showTask(t.properties.id);
    if (map.queryRenderedFeatures(box, { layers: ['meet'] })[0]) return showMeet();
    var fv = map.queryRenderedFeatures(box, { layers: ['favs'] })[0]; if (fv) return showFav(fv.properties.k);
    var l = map.queryRenderedFeatures(box, { layers: ['tour'] })[0]; if (l) return showTour(l.properties.i);
    var pk = map.queryRenderedFeatures(box, { layers: ['parks'] })[0]; if (pk) return showPark(pk.properties.i);
    var poi = map.queryRenderedFeatures([[p.x - 8, p.y - 14], [p.x + 8, p.y + 4]], { layers: map.getLayer('opoi') ? ['poi', 'opoi'] : ['poi'] })[0]; if (poi) return poi.layer.id === 'opoi' ? showOvPoi(poi) : showPoi(poi);
    var f0 = map.queryRenderedFeatures(p, { layers: ['vis'] })[0] || map.queryRenderedFeatures(p, { layers: BLD() })[0];
    var dz = map.queryRenderedFeatures(p, { layers: ['danger'] }).sort(function (a, b) { return (b.properties.op || 0) - (a.properties.op || 0); })[0];
    if (dz && !(f0 && map.getZoom() >= 16)) return showZone(dz.properties);
    var f = map.queryRenderedFeatures(p, { layers: ['vis'] })[0] || map.queryRenderedFeatures(p, { layers: BLD() })[0];
    if (f) return showBld(f, e.lngLat);
    if (openSheet === 'card') hideCard();
  });
  map.on('contextmenu', function (e) { if (!picking()) setWaypoint(e.lngLat); });
  map.on('touchstart', function (e) {
    clearTimeout(lpT);
    if (e.originalEvent.touches.length > 1 || picking()) return;
    lpStart = e.point; var ll = e.lngLat;
    lpT = setTimeout(function () { longPressed = true; setWaypoint(ll); if (navigator.vibrate) navigator.vibrate(20); setTimeout(function () { longPressed = false; }, 700); }, 550);
  });
  map.on('touchmove', function (e) { if (lpStart && (Math.abs(e.point.x - lpStart.x) > 8 || Math.abs(e.point.y - lpStart.y) > 8)) clearTimeout(lpT); });
  map.on('touchend', function () { clearTimeout(lpT); });
  map.on('touchcancel', function () { clearTimeout(lpT); });
  map.on('dragstart', function () { if (follow) { follow = false; $('loc').classList.remove('on'); } if (NAV && NAV.live) { navFollow = false; $('navre').style.display = ''; } });
  map.on('rotate', function () {
    var b = map.getBearing();
    $('north').style.display = Math.abs(b) > 0.5 ? 'grid' : 'none';
    $('nsvg').style.transform = 'rotate(' + (-b) + 'deg)';
  });
}
function bindUI() {
  $('zin').onclick = function () { map.zoomIn(); };
  $('zout').onclick = function () { map.zoomOut(); };
  $('north').onclick = function () { map.easeTo({ bearing: 0 }); };
  $('loc').onclick = function () { startCompass(); startLocate(true); };
  $('add').onclick = function () { openForm(null); };
  $('rclose').onclick = clearRoute;
  $('navend').onclick = function () { endNav('Trajeto encerrado'); };
  $('navre').onclick = function () { navFollow = true; this.style.display = 'none'; navUpdate(true); };
  $('navover').onclick = function () {
    if (!NAV) return; navFollow = false; $('navre').style.display = '';
    var bb = new maplibregl.LngLatBounds(); NAV.coords.forEach(function (c) { bb.extend(c); });
    map.fitBounds(bb, { pitch: 0, bearing: 0, padding: { top: 200, bottom: 160, left: 40, right: 40 }, maxZoom: 16 });
  };
  $('navmute').onclick = function () { navMute = !navMute; store.set('cwb.navmute', navMute); this.setAttribute('aria-pressed', !navMute); if (navMute && window.speechSynthesis) speechSynthesis.cancel(); };
  $('q').addEventListener('input', function () {
    $('qx').style.display = this.value ? 'grid' : 'none';
    clearTimeout(sT); var v = this.value; suggestLocal(v); sT = setTimeout(function () { doSearch(v); }, 280);
  });
  $('q').addEventListener('keydown', searchKeys);
  $('q').addEventListener('focus', function () { if (this.value.trim().length >= 2) suggestLocal(this.value); });
  $('quick').addEventListener('click', function (e) {
    var fb = e.target.closest('[data-fav]'); if (fb) { var fv = findFav(fb.dataset.fav); if (fv) { follow = false; $('loc').classList.remove('on'); map.flyTo({ center: fv.c, zoom: Math.max(map.getZoom(), 16) }); showFav(fv.k); } return; }
    var b = e.target.closest('[data-id]'); if (!b) return; var t = findTask(b.dataset.id); if (!t) return;
    follow = false; $('loc').classList.remove('on'); map.flyTo({ center: t.c, zoom: Math.max(map.getZoom(), 16) }); showTask(t.id);
  });
  $('qx').onclick = function () { $('q').value = ''; $('qx').style.display = 'none'; $('res').style.display = 'none'; $('q').focus(); };
  $('menubtn').onclick = function () { panelOpen() ? closePanel() : openPanel(); };
  $('pclose').onclick = closePanel;
  $('prail').addEventListener('click', function (e) { var b = e.target.closest('[data-t]'); if (b) openPanel(b.dataset.t); });
  $('pbody').addEventListener('click', panelClick);
  $('pbody').addEventListener('input', panelInput);
  $('legx').onclick = closePanel;

  $('listx').onclick = function () { show(null); };
  $('listadd').onclick = function () { openForm(null); };
  [].forEach.call(document.querySelectorAll('#list .tabs button'), function (b) {
    b.onclick = function () {
      listTab = b.dataset.t;
      [].forEach.call(document.querySelectorAll('#list .tabs button'), function (x) { x.setAttribute('aria-selected', x === b); });
      renderList();
    };
  });
  $('listbody').addEventListener('click', function (e) {
    var b = e.target.closest('[data-id]'); if (!b) return;
    var t = findTask(b.dataset.id); if (!t) return;
    follow = false; $('loc').classList.remove('on');
    map.flyTo({ center: t.c, zoom: Math.max(map.getZoom(), 15.5) }); showTask(t.id);
  });
  $('legbody').addEventListener('click', function (e) {
    var tb = e.target.closest('[data-theme]');
    if (tb) { themeMode = tb.dataset.theme; store.set('cwb.theme', themeMode); applyTheme(true); renderLegend(); return; }
    var b = e.target.closest('[data-c]'); if (!b) return;
    var id = b.dataset.c, i = catsOn.indexOf(id);
    if (i > -1) catsOn.splice(i, 1); else catsOn.push(id);
    store.set('cwb.cats2', catsOn); applyCats(); b.setAttribute('aria-pressed', catsOn.indexOf(id) > -1);
  });
  $('auto').setAttribute('aria-pressed', autoVisit);
  $('auto').onclick = function () { autoVisit = !autoVisit; store.set('cwb.auto', autoVisit); this.setAttribute('aria-pressed', autoVisit); };
  var armed = false, armT;
  $('clr').onclick = function () {
    if (!armed) { armed = true; this.textContent = 'Toque de novo para confirmar'; var b = this; armT = setTimeout(function () { armed = false; b.textContent = 'Limpar visitas'; }, 3500); return; }
    clearTimeout(armT); armed = false; this.textContent = 'Limpar visitas';
    visited = []; poiVisited = {}; store.set('cwb.visited', visited); store.set('cwb.poivisit', poiVisited); renderVisited(); toast('Visitas apagadas');
  };
  /* formulário */
  $('form').addEventListener('submit', saveForm);
  $('formx').onclick = $('fcancel').onclick = function () { F = null; show(null); };
  $('fdel').onclick = delTask;
  $('ftypes').addEventListener('click', function (e) { var b = e.target.closest('[data-t]'); if (!b) return; readForm(); F.type = b.dataset.t; drawForm(); });
  $('fglyphs').addEventListener('click', function (e) { var b = e.target.closest('[data-g]'); if (!b) return; F.glyph = b.dataset.g; drawForm(); });
  $('fhasdue').onchange = function () { $('fduefields').style.display = this.checked ? '' : 'none'; lift(); };
  $('fpick').onclick = startPick;
  $('pickcross').innerHTML = ringSVG(52);
  var faT = null;
  $('faddr').addEventListener('input', function () {
    var v = this.value; clearTimeout(faT);
    faT = setTimeout(function () { geoSearch(v, function (list) { addrList($('faddrres'), list, function (r) { F.c = r.c; F.addr = r.label + (r.sub ? ' · ' + r.sub.split(', ')[0] : ''); $('faddr').value = ''; $('faddrres').innerHTML = ''; drawLoc(); }); }); }, 500);
  });
  $('ffor').addEventListener('click', function (e) {
    var b = e.target.closest('[data-m]'); if (!b) return; readForm();
    var id = b.dataset.m;
    if (id === 'all') F.assignees = ['all'];
    else {
      F.assignees = F.assignees.filter(function (x) { return x !== 'all'; });
      var i = F.assignees.indexOf(id); if (i > -1) F.assignees.splice(i, 1); else F.assignees.push(id);
      if (!F.assignees.length) F.assignees = [myId()];
    }
    drawForm();
  });
  $('grpx').onclick = closePanel;
  $('grpbtn').onclick = function () { if (panelOpen() && ptab === 'grupo') closePanel(); else { openPanel('grupo'); if (inGroup()) sync(); } };
  $('fme').onclick = function () {
    if (me) { F.c = me.slice(); F.addr = ''; reverse(F.c); drawLoc(); }
    else { toast('Ative a localização e tente de novo'); startLocate(false); }
  };
  $('pickok').onclick = function () { endPick(true); };
  $('pickno').onclick = function () { endPick(false); };
  window.addEventListener('resize', lift);
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    if (picking()) return endPick(false);
    show(null); closePanel(); $('res').style.display = 'none';
  });
}

/* ---------- painel lateral (Exploração) ---------- */
var RAIL = {
  rota: '<path d="M12 2.5 20 21l-8-4.2L4 21z" fill="currentColor"/>',
  missoes: '<path d="M4 5c3-1.5 5.5-1.5 8 0v15c-2.5-1.5-5-1.5-8 0zM20 5c-3-1.5-5.5-1.5-8 0v15c2.5-1.5 5-1.5 8 0z" fill="currentColor"/>',
  locais: '<circle cx="10.5" cy="10.5" r="6" fill="none" stroke="currentColor" stroke-width="2.6"/><path d="m15 15 5.5 5.5" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
  zonas: '<path d="M12 2.5 22 20.5H2z" fill="currentColor"/><path d="M12 9v5.5M12 16.8v.4" stroke="#1d2232" stroke-width="2.4" stroke-linecap="round"/>',
  grupo: '<circle cx="8" cy="8" r="3.3" fill="currentColor"/><circle cx="16.5" cy="9" r="2.8" fill="currentColor"/><path d="M2 19.5c0-3.6 2.7-6 6-6s6 2.4 6 6zM13.5 19.5c.3-2.3-.6-4.2-1.8-5.3 4.2-1.2 8.3.9 8.3 5.3z" fill="currentColor"/>',
  colecao: '<path d="M12 2.5l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 16.5l-5.4 2.9 1-6.1L3.2 9l6.1-.9z" fill="currentColor"/>',
  progresso: '<path d="M7 3h10v2h3.5v2.5c0 2.6-2 4.6-4.4 4.9-.8 1.6-2.2 2.7-3.9 3V18h3.3v2.5H8.5V18h3.3v-2.6c-1.7-.3-3.1-1.4-3.9-3C5.5 12.1 3.5 10.1 3.5 7.5V5H7z" fill="currentColor"/>',
  legenda: '<circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M12 10.5v6.5" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><circle cx="12" cy="7.3" r="1.5" fill="currentColor"/>'
};
var TABS = [['rota', 'Rota'], ['missoes', 'Missões'], ['locais', 'Exploração'], ['colecao', 'Coleção'], ['progresso', 'Progresso'], ['zonas', 'Perigo'], ['grupo', 'Grupo'], ['legenda', 'Legenda']];
var ptab = store.get('cwb.ptab', 'missoes'), routeFrom = null, routeTo2 = null;
function panelOpen() { var p = $('panel'); return !!(p && p.classList.contains('open')); }
function openPanel(tab) {
  if (picking()) cancelPickQuiet();
  if (tab) ptab = tab; store.set('cwb.ptab', ptab);
  if (window.innerWidth < 760) show(null);
  $('panel').classList.add('open'); $('menubtn').setAttribute('aria-expanded', 'true'); renderPanel();
}
function parkSheets() {
  ['leg', 'grp'].forEach(function (k) { var e = $(k); if (e.parentNode.id === 'pbody') { $('holder').appendChild(e); e.style.display = 'none'; } });
}
function closePanel() {
  if (!panelOpen()) return;
  $('panel').classList.remove('open'); $('menubtn').setAttribute('aria-expanded', 'false'); parkSheets();
}
var CHK = '<svg class="ck" width="22" height="22" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path class="v" d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="currentColor" stroke-width="2.6"/></svg>';
var CHEV = '<svg class="chev" width="18" height="18" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>';
function prow(o) {
  return '<button class="prow' + (o.cls ? ' ' + o.cls : '') + '"' + (o.data ? ' ' + o.data : '') + '>' + (o.icon || '') + '<span class="pt">' + esc(o.t) + (o.s ? '<small>' + esc(o.s) + '</small>' : '') + '</span>' + (o.right || '') + '</button>';
}
var showDone = false, zonesOn = store.get('cwb.zonesOn', true);
function renderPanel() {
  $('prail').innerHTML = TABS.map(function (t) {
    var badge = (t[0] === 'missoes' && +$('mcount').textContent) || (t[0] === 'zonas' && newsZones.length) ? '<i class="dia"></i>' : '';
    return '<button data-t="' + t[0] + '" aria-label="' + t[1] + '" aria-selected="' + (ptab === t[0]) + '" class="' + (ptab === t[0] ? 'on' : '') + '"><svg width="24" height="24" viewBox="0 0 24 24">' + RAIL[t[0]] + '</svg>' + badge + '</button>';
  }).join('');
  $('ptitle').textContent = TABS.filter(function (t) { return t[0] === ptab; })[0][1];
  var b = $('pbody');
  parkSheets();
  if (ptab === 'legenda' || ptab === 'grupo') {
    var el = $(ptab === 'legenda' ? 'leg' : 'grp'); b.innerHTML = ''; b.appendChild(el); el.style.display = 'block';
    if (ptab === 'grupo') renderGroup(); else renderLegend();
    return;
  }
  var h = '';
  if (ptab === 'missoes') {
    h += prow({ t: 'Nova tarefa', icon: '<span class="pplus">+</span>', data: 'data-act="new"' });
    var open = tasks.filter(function (t) { return !t.done; }), mine = {};
    if (inGroup()) open.forEach(function (t) { if (t.type !== 'place' && isMine(t)) mine[t.id] = 1; });
    var byDue = function (a, c) { var da = parseDue(a.due), dc = parseDue(c.due); return (da ? da.getTime() : 9e15) - (dc ? dc.getTime() : 9e15); };
    [['Para mim', 'mine'], ['Missões principais', 'main'], ['Missões secundárias', 'side'], ['Atividades', 'act'], ['Lugares pessoais', 'place']].forEach(function (g) {
      var items = open.filter(function (t) { return g[1] === 'mine' ? mine[t.id] : (t.type === g[1] && !mine[t.id]); }).sort(byDue);
      if (!items.length) return;
      h += '<div class="psec">' + g[0] + '</div>' + items.map(function (t) {
        var d = parseDue(t.due);
        return prow({ t: t.title, s: (t.who ? t.who : TYPES[t.type].label) + (d ? ' · ' + left(d - new Date()) : ''), icon: '<img src="' + iconURL(taskIcon(t)) + '" alt="">', data: 'data-task="' + esc(t.id) + '"', right: (d ? '<span class="pdia"></span>' : '') + CHEV });
      }).join('');
    });
    if (!open.length) h += '<p class="pinfo">Nenhuma tarefa ativa.</p>';
    var done = tasks.filter(function (t) { return t.done; });
    if (done.length) {
      h += '<div class="psec">Histórico</div>' + prow({ t: 'Concluídas', s: done.length + (done.length === 1 ? ' tarefa' : ' tarefas'), icon: '<span class="pplus">✓</span>', data: 'data-act="done"', right: '<svg class="chev" width="18" height="18" viewBox="0 0 24 24"><path d="' + (showDone ? 'M5 9l7 7 7-7' : 'M9 5l7 7-7 7') + '" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>' });
      if (showDone) h += done.sort(function (a, c) { return (c.doneAt || 0) - (a.doneAt || 0); }).map(function (t) {
        return prow({ t: t.title, s: 'Concluída' + (t.doneAt ? ' em ' + fmtDate(new Date(t.doneAt)) : ''), cls: 'dim', icon: '<img src="' + iconURL(taskIcon(t)) + '" alt="">', data: 'data-task="' + esc(t.id) + '"' });
      }).join('');
    }
  } else if (ptab === 'locais') {
    if (favs.length) h += '<div class="psec">Meus favoritos</div>' + favs.map(function (f) { return prow({ t: f.n, s: (CAT_NAME[f.cat] || 'Local') + (me ? ' · ' + fmtDist(dist(me, f.c)) : ''), icon: '<img src="' + iconURL(favIcon(f.icon)) + '" alt="">', data: 'data-fav="' + esc(f.k) + '"', right: CHEV }); }).join('');
    [['Compras', ['mall', 'cloth', 'shop', 'market', 'pet']], ['Comida e bebida', ['food', 'pizza', 'burger', 'cafe', 'bakery', 'icecream', 'bar']], ['Saúde', ['pharmacy', 'hospital']],
     ['Serviços', ['bank', 'atm', 'post', 'lottery', 'hair']], ['Carro', ['fuel', 'ev', 'carrepair', 'carwash', 'parking']], ['Transporte', ['bus']], ['Lazer', ['fun', 'gym', 'hotel']], ['Comunidade e segurança', ['school', 'worship', 'police']]].forEach(function (g) {
      h += '<div class="psec">' + g[0] + '</div>' + g[1].map(function (k) {
        var f = FILTERS.filter(function (x) { return x.k === k; })[0], on = catsOn.indexOf(k) > -1;
        return prow({ t: f.n, s: on ? 'Visível no mapa' : 'Oculto', cls: on ? 'chk' : 'chk off', icon: '<img src="' + iconURL(f.i) + '" alt="">', data: 'data-cat="' + k + '"', right: CHK });
      }).join('');
    });
    h += '<div class="psec">Pontos turísticos · ' + colCount() + ' de ' + LANDMARKS.length + ' descobertos</div>' + LANDMARKS.map(function (l, i) {
      return prow({ t: l.n, s: (isCol(l) ? 'Descoberto' : 'Não descoberto') + (me ? ' · ' + fmtDist(dist(me, l.c)) : ''), cls: isCol(l) ? '' : 'dim', icon: '<img src="' + iconURL(tourIcon(l)) + '" alt="">', data: 'data-tour="' + i + '"', right: CHEV });
    }).join('');
  } else if (ptab === 'colecao') {
    h += colHTML();
  } else if (ptab === 'progresso') {
    h += progressHTML();
  } else if (ptab === 'zonas') {
    h += prow({ t: 'Mostrar áreas de perigo', cls: zonesOn ? 'chk' : 'chk off', icon: '<img src="' + iconURL('ic|e0313b|ffffff|alert|0') + '" alt="">', data: 'data-act="zones"', right: CHK });
    var nz = newsZones.slice().sort(function (a, c) { return c.ts - a.ts; });
    h += '<div class="psec">Ocorrências recentes</div>' + (nz.length ? nz.map(function (z) {
      return prow({ t: z.place + (z.city ? ' · ' + z.city : ''), s: ago(z.ts) + ' · ' + z.kind, icon: '<span class="pz"></span>', data: 'data-zn="' + esc(z.id) + '"', right: CHEV });
    }).join('') : '<p class="pinfo">Nenhuma ocorrência nas últimas horas. O app busca notícias a cada 5 minutos.</p>');
    h += '<div class="psec">Áreas de risco conhecidas</div>' + RISK.map(function (z, i) {
      return prow({ t: z.n, s: z.k + (me ? ' · ' + fmtDist(dist(me, z.c)) : ''), icon: '<span class="pz k"></span>', data: 'data-zs="' + i + '"', right: CHEV });
    }).join('');
  } else if (ptab === 'rota') {
    h += '<div class="psec">Traçar rota</div>' +
      '<label class="plab" for="rfrom">Saindo de</label><input class="pin" id="rfrom" type="text" autocomplete="off" placeholder="Minha localização" value="' + esc(routeFrom ? routeFrom.label : '') + '"><div class="pres" id="rfromres"></div>' +
      '<label class="plab" for="rto">Indo para</label><input class="pin" id="rto" type="text" autocomplete="off" placeholder="Endereço, lugar ou estabelecimento" value="' + esc(routeTo2 ? routeTo2.label : '') + '"><div class="pres" id="rtores"></div>' +
      '<button class="btn p pgo" data-act="go">Traçar rota</button>';
    if (activeRoute) h += '<div class="psec">Rota ativa</div>' + prow({ t: activeRoute.label || 'Destino', s: fmtDist(activeRoute.dist) + ' · ' + fmtTime(activeRoute.time), icon: '<span class="pplus">➜</span>', data: 'data-act="clear"', right: '<span class="pcancel">Cancelar</span>' });
    h += '<p class="pinfo">Também dá para traçar rota tocando num estabelecimento, numa construção ou segurando o dedo em qualquer ponto do mapa.</p>';
  }
  b.innerHTML = h;
}
var rT = null;
function panelInput(e) {
  var t = e.target; if (t.id !== 'rfrom' && t.id !== 'rto') return;
  if (t.id === 'rfrom') routeFrom = null; else routeTo2 = null;
  var box = $(t.id + 'res'), v = t.value; clearTimeout(rT);
  rT = setTimeout(function () {
    geoSearch(v, function (list) {
      addrList(box, list, function (r) {
        if (t.id === 'rfrom') routeFrom = r; else routeTo2 = r;
        t.value = r.label; box.innerHTML = '';
      });
    });
  }, 500);
}
function panelClick(e) {
  var b = e.target.closest('button'); if (!b || b.closest('.pres') || b.closest('#leg') || b.closest('#grp')) return;
  var d = b.dataset, small = window.innerWidth < 760;
  var fly = function (c, z) { follow = false; $('loc').classList.remove('on'); map.flyTo({ center: c, zoom: Math.max(map.getZoom(), z || 15.5) }); if (small) closePanel(); };
  if (d.act === 'new') { if (small) closePanel(); openForm(null); }
  else if (d.act === 'done') { showDone = !showDone; renderPanel(); }
  else if (d.task) { var t = findTask(d.task); if (t) { fly(t.c); showTask(t.id); } }
  else if (d.cat) { var i = catsOn.indexOf(d.cat); if (i > -1) catsOn.splice(i, 1); else catsOn.push(d.cat); store.set('cwb.cats2', catsOn); applyCats(); renderPanel(); }
  else if (d.tour) { fly(LANDMARKS[+d.tour].c, 15); showTour(+d.tour); }
  else if (d.t2) openPanel(d.t2);
  else if (d.col != null) { var ci = COL.items[+d.col]; if (ci) colShow(ci, false); }
  else if (d.fav) { var fv = findFav(d.fav); if (fv) { fly(fv.c, 16); showFav(fv.k); } }
  else if (d.city) { expCity = expCity === d.city ? null : d.city; renderPanel(); }
  else if (d.bairro != null && EXP) { var bb = EXP.b[+d.bairro]; fly(bb.mid, 14.5); }
  else if (d.act === 'meet') { if (meet) { fly(meet.c, 15); showMeet(); } }
  else if (d.act === 'zones') { zonesOn = !zonesOn; store.set('cwb.zonesOn', zonesOn); ['danger', 'danger-line'].forEach(function (l) { map.setLayoutProperty(l, 'visibility', zonesOn ? 'visible' : 'none'); }); renderPanel(); }
  else if (d.zn) { var z = null; newsZones.forEach(function (x) { if (x.id === d.zn) z = x; }); if (z) { fly([z.lon, z.lat], 15); showZone({ zn: z.id }); } }
  else if (d.zs != null) { var r = RISK[+d.zs]; fly(r.c, 15); showZone({ zs: +d.zs }); }
  else if (d.act === 'go') {
    if (!routeTo2) { toast('Escolha o destino na lista de endereços'); return; }
    if (small) closePanel();
    routeTo(routeTo2.c, routeTo2.label, routeFrom ? routeFrom.c : null);
  }
  else if (d.act === 'clear') clearRoute();
}

/* ---------- grupo: pessoas, localização em tempo real e tarefas compartilhadas ---------- */
var G = store.get('cwb.group', null);
var myPhoto = store.get('cwb.myphoto', null);
var lastSync = store.get('cwb.lastSync', 0);
var shareLoc = store.get('cwb.shareLoc', true);
var pending = store.get('cwb.pending', {});
var memberMarkers = {};
function inGroup() { return !!(G && G.token && G.group && API); }
function myId() { return G && G.group ? G.group.me : null; }
function memberName(id) { var m = null; ((G && G.group && G.group.members) || []).forEach(function (x) { if (x.id === id) m = x; }); return m ? m.name : null; }
function isMine(t) { var a = t.assignees || []; return a.indexOf('all') > -1 || a.indexOf(myId()) > -1; }
function apiCall(path, body) {
  var h = { 'content-type': 'application/json' }; if (G && G.token) h.authorization = 'Bearer ' + G.token;
  return fetch(API + path, { method: body ? 'POST' : 'GET', headers: h, body: body ? JSON.stringify(body) : undefined }).then(function (r) {
    return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { var e = new Error(j.error || 'Falha na conexão'); e.status = r.status; throw e; } return j; });
  });
}
function groupBoot() {
  if (inGroup()) sync();
  setInterval(function () { if (inGroup() && !document.hidden) sync(); }, 15000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden && inGroup()) { sync(); loadZones(); } });
}
var syncing = false;
function sync() {
  if (syncing || !inGroup()) return; syncing = true;
  flushPending().then(function () { return apiCall('/sync?since=' + lastSync); }).then(function (j) {
    G.group = j.group; store.set('cwb.group', G);
    var notify = [];
    j.tasks.forEach(function (r) {
      var i = -1; tasks.forEach(function (t, k) { if (t.id === r.id) i = k; });
      if (pending[r.id]) return;
      if (meetSync(r)) return;
      if (r.deleted) { if (i > -1) tasks.splice(i, 1); return; }
      var t = r.data; t.shared = true; t.updated = r.updated; t.author = t.author || r.author;
      if (i > -1) { if ((tasks[i].updated || 0) <= r.updated) tasks[i] = t; }
      else { tasks.push(t); if (lastSync && t.author !== myId() && isMine(t) && !t.done) notify.push(t); }
    });
    lastSync = j.now; store.set('cwb.lastSync', lastSync); saveTasks(); renderTasks(); renderMembers(); meetTick();
    if (panelOpen() && ptab === 'grupo' && inGroup()) renderGroup(); if (panelOpen() && ptab === 'missoes') renderPanel();
    if (notify.length) toast('Nova tarefa de ' + (memberName(notify[0].author) || 'alguém') + ': ' + notify[0].title);
  }).catch(function (e) { if (e.status === 401) leaveLocal('Você não faz mais parte do grupo.'); }).then(function () { syncing = false; });
}
function flushPending() {
  var ids = Object.keys(pending); if (!ids.length || !inGroup()) return Promise.resolve();
  return ids.reduce(function (p, id) {
    return p.then(function () {
      var op = pending[id];
      return (op.del ? apiCall('/task/delete', { id: id }) : apiCall('/task', { task: op.task })).then(function (r) {
        delete pending[id]; store.set('cwb.pending', pending);
        var t = findTask(id); if (t && r.updated) { t.updated = r.updated; saveTasks(); }
      });
    });
  }, Promise.resolve()).catch(function () {});
}
function pushTask(t) {
  if (!inGroup() || !t.shared) return;
  var o = JSON.parse(JSON.stringify(t)); delete o.updated;
  pending[t.id] = { task: o }; store.set('cwb.pending', pending); flushPending();
}
function pushDelete(t) { if (!inGroup() || !t.shared) return; pending[t.id] = { del: true }; store.set('cwb.pending', pending); flushPending(); }
var lastLocSent = null, lastLocT = 0;
function pushLoc(acc, hd) {
  if (!inGroup() || !shareLoc || !me) return;
  var now = Date.now();
  if (now - lastLocT < 8000 || (lastLocSent && now - lastLocT < 30000 && dist(lastLocSent, me) < 20)) return;
  lastLocT = now; lastLocSent = me.slice();
  apiCall('/loc', { lon: +me[0].toFixed(6), lat: +me[1].toFixed(6), acc: Math.round(acc || 0), hd: hd }).catch(function () {});
}
function renderMembers() {
  var seen = {};
  if (inGroup() && map) G.group.members.forEach(function (m) {
    if (m.id === myId() || !m.loc) return; seen[m.id] = 1;
    var mk = memberMarkers[m.id];
    if (!mk) {
      var el = document.createElement('button'); el.className = 'mem';
      el.addEventListener('click', function (e) { e.stopPropagation(); showMember(el.dataset.id); });
      mk = memberMarkers[m.id] = new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat([m.loc.lon, m.loc.lat]).addTo(map);
    }
    var e2 = mk.getElement(); e2.dataset.id = m.id; e2.setAttribute('aria-label', m.name);
    e2.innerHTML = '<span class="mb" style="background:' + esc(m.color) + '">' + esc(m.name.charAt(0).toUpperCase()) + '</span><span class="mn">' + esc(m.name) + '</span>';
    e2.classList.toggle('stale', Date.now() - m.loc.ts > 10 * 60000);
    mk.setLngLat([m.loc.lon, m.loc.lat]);
  });
  Object.keys(memberMarkers).forEach(function (id) { if (!seen[id]) { memberMarkers[id].remove(); delete memberMarkers[id]; } });
}
function showMember(id) {
  var m = null; G.group.members.forEach(function (x) { if (x.id === id) m = x; }); if (!m || !m.loc) return;
  var c = [m.loc.lon, m.loc.lat];
  showCard({ title: m.name, sub: 'Do seu grupo', color: m.color, avBg: m.color, photo: m.photo || null, icon: m.photo ? null : 'ic|' + m.color.slice(1) + '|111111|L:' + m.name.charAt(0).toUpperCase() + '|0',
    rows: distRow(c).concat([['Atualizado', ago(m.loc.ts)]]).concat(m.loc.acc ? [['Precisão', 'cerca de ' + fmtDist(m.loc.acc)]] : []),
    actions: [{ label: 'Iniciar trajeto', primary: true, fn: function () { routeTo(c, m.name); } },
      { label: 'Criar tarefa para ' + m.name, fn: function () { openForm(null, { c: c, assign: [m.id] }); } }] });
}
function leaveLocal(msg) {
  G = null; store.set('cwb.group', null); lastSync = 0; store.set('cwb.lastSync', 0); pending = {}; store.set('cwb.pending', {});
  tasks = tasks.filter(function (t) { return !t.shared; }); saveTasks(); renderTasks(); renderMembers();
  if (panelOpen() && ptab === 'grupo') renderGroup(); if (msg) toast(msg);
}
function joined(j, shareOld) {
  G = { token: j.token, group: j.group }; store.set('cwb.group', G); lastSync = 0; store.set('cwb.lastSync', 0);
  if (shareOld) tasks.forEach(function (t) { if (!t.shared) { t.shared = true; t.author = myId(); if (t.type !== 'place') t.assignees = [myId()]; pushTask(t); } });
  saveTasks(); renderGroup(); sync(); if (me) { lastLocT = 0; pushLoc(0, null); }
  if (myPhoto) apiCall('/photo', { photo: myPhoto }).catch(function () {});
}
var leaveArmed = false;
function renderGroup() { renderGroup0(); if (inGroup()) meetBlock(); }
function renderGroup0() {
  var b = $('grpbody');
  if (!API) { b.innerHTML = '<p class="info">O grupo funciona quando o app está publicado junto com o servidor. Veja o LEIA-ME.</p>'; return; }
  if (!inGroup()) {
    b.innerHTML = '<p class="info">Crie um grupo e mande o código para quem você quiser, como sua namorada. Vocês vão ver a localização um do outro e poderão criar tarefas um para o outro.</p>' +
      '<h3 class="h">Criar grupo</h3><label for="gname">Seu nome</label><input type="text" id="gname" maxlength="40" placeholder="Ex.: Lucas">' +
      '<label for="ggroup">Nome do grupo</label><input type="text" id="ggroup" maxlength="40" placeholder="Ex.: Nós dois">' +
      '<label class="chk"><input type="checkbox" id="gold" checked> Levar minhas tarefas atuais para o grupo</label>' +
      '<button class="btn p" id="gcreate" style="width:100%">Criar grupo</button>' +
      '<h3 class="h">Entrar com código</h3><label for="gcode">Código do convite</label><input type="text" id="gcode" maxlength="8" placeholder="Ex.: K7M2QX" autocapitalize="characters">' +
      '<label for="gname2">Seu nome</label><input type="text" id="gname2" maxlength="40" placeholder="Ex.: Ana">' +
      '<button class="btn p" id="gjoin" style="width:100%">Entrar no grupo</button><div class="err" id="gerr"></div>' + photoBlock();
    bindPhoto();
    var err = function (e) { $('gerr').textContent = e.message || 'Não foi possível conectar.'; $('gerr').style.display = 'block'; };
    $('gcreate').onclick = function () {
      var n = $('gname').value.trim(); if (!n) return err({ message: 'Informe seu nome.' });
      this.disabled = true; var shareOld = $('gold').checked;
      apiCall('/group', { name: n, groupName: $('ggroup').value.trim() }).then(function (j) { joined(j, shareOld); toast('Grupo criado'); }).catch(err).then(function () { var x = $('gcreate'); if (x) x.disabled = false; });
    };
    $('gjoin').onclick = function () {
      var c = $('gcode').value.trim(), n = $('gname2').value.trim(); if (!c || !n) return err({ message: 'Informe o código e seu nome.' });
      this.disabled = true;
      apiCall('/join', { code: c, name: n }).then(function (j) { joined(j, false); toast('Você entrou no grupo ' + j.group.name); }).catch(err).then(function () { var x = $('gjoin'); if (x) x.disabled = false; });
    };
    return;
  }
  var g = G.group, invite = 'Entre no meu grupo no ViceMaps: abra ' + location.origin + location.pathname + ' , toque em Grupo e use o código ' + g.code;
  b.innerHTML = '<div class="gname h">' + esc(g.name) + '</div>' +
    '<div class="code"><span>Código do convite</span><b>' + esc(g.code) + '</b></div>' +
    '<button class="btn" id="gcopy" style="width:100%">Copiar convite</button>' +
    '<h3 class="h">Pessoas</h3>' + g.members.map(function (m) {
      var st = m.loc ? 'localização ' + ago(m.loc.ts) : 'sem localização';
      return '<button class="memrow" data-id="' + esc(m.id) + '"><span class="mb" style="background:' + esc(m.color) + '">' + (m.photo ? '<img src="' + esc(m.photo) + '" alt="">' : esc(m.name.charAt(0).toUpperCase())) + '</span><span><b>' + esc(m.name) + (m.id === g.me ? ' (você)' : '') + '</b><small>' + esc(st) + '</small></span></button>';
    }).join('') +
    photoBlock() +
    '<label class="chk"><input type="checkbox" id="gshare"' + (shareLoc ? ' checked' : '') + '> Compartilhar minha localização com o grupo</label>' +
    '<p class="info">A localização é enviada enquanto o app está aberto na tela.</p>' +
    '<button class="btn d" id="gleave" style="width:100%">' + (leaveArmed ? 'Toque de novo para sair' : 'Sair do grupo') + '</button>';
  bindPhoto();
  $('gcopy').onclick = function () {
    var done = function () { toast('Convite copiado. Cole no WhatsApp para enviar.'); };
    try { navigator.clipboard.writeText(invite).then(done, function () { prompt0(invite); }); } catch (e) { prompt0(invite); }
  };
  $('gshare').onchange = function () {
    shareLoc = this.checked; store.set('cwb.shareLoc', shareLoc);
    if (!shareLoc) apiCall('/loc', { off: true }).catch(function () {}); else { lastLocT = 0; pushLoc(0, null); }
  };
  $('gleave').onclick = function () {
    if (!leaveArmed) { leaveArmed = true; renderGroup(); setTimeout(function () { leaveArmed = false; if (panelOpen() && ptab === 'grupo') renderGroup(); }, 3500); return; }
    leaveArmed = false; apiCall('/leave', {}).catch(function () {}).then(function () { leaveLocal('Você saiu do grupo'); });
  };
  [].forEach.call(b.querySelectorAll('.memrow'), function (r) {
    r.onclick = function () { var m = null; g.members.forEach(function (x) { if (x.id === r.dataset.id) m = x; }); if (m && m.loc && m.id !== g.me) { map.flyTo({ center: [m.loc.lon, m.loc.lat], zoom: 16 }); showMember(m.id); } };
  });
}
function photoBlock() {
  return '<h3 class="h">Sua foto nas missões</h3><div class="phrow"><span class="phbig">' + (myPhoto ? '<img src="' + esc(myPhoto) + '" alt="">' : 'Sem foto') + '</span>' +
    '<label class="btn" for="gphoto" style="flex:1;text-align:center;cursor:pointer;display:grid;place-items:center;margin:0">' + (myPhoto ? 'Trocar foto' : 'Escolher foto') + '</label>' +
    '<input type="file" id="gphoto" accept="image/*" style="position:absolute;width:1px;height:1px;opacity:0"></div>';
}
function bindPhoto() {
  var inp = $('gphoto'); if (!inp) return;
  inp.onchange = function () {
    var f = inp.files && inp.files[0]; if (!f) return;
    var img = new Image(), url = URL.createObjectURL(f);
    img.onload = function () {
      var S = 128, cv = document.createElement('canvas'); cv.width = cv.height = S;
      var m = Math.min(img.width, img.height), x = cv.getContext('2d');
      x.drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, S, S);
      myPhoto = cv.toDataURL('image/jpeg', 0.82); store.set('cwb.myphoto', myPhoto); URL.revokeObjectURL(url);
      if (inGroup()) apiCall('/photo', { photo: myPhoto }).then(function () { sync(); }).catch(function () { toast('Não foi possível enviar a foto agora'); });
      renderGroup(); toast('Foto atualizada');
    };
    img.onerror = function () { toast('Não consegui abrir essa imagem'); };
    img.src = url;
  };
}
function prompt0(text) { toast('Código: ' + (G && G.group ? G.group.code : '')); }

/* ---------- conta e colecionáveis: início ---------- */
bindLogin();
if ($('c3close')) { $('c3close').onclick = colHide; $('col3d').addEventListener('click', function (e) { if (e.target.id === 'col3d') colHide(); }); }
if ($('c3open')) $('c3open').onclick = function () { colHide(); openPanel('colecao'); };
document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && $('col3d') && !$('col3d').hidden) colHide(); });
authStart();

/* ---------- modo app (offline e instalação) ---------- */
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
}
})();
