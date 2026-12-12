/* Estilo do mapa: paleta inspirada no mapa do jogo, dados OpenStreetMap via OpenFreeMap */
var PALETA = {
  out: '#1a2232',        // fora da região
  land: '#c3c8d0',       // quadras / chão
  civic: '#c8ccd5',
  ind: '#bcc2cb',
  road: '#dde1e6',
  roadEdge: '#eff1f4',
  svc: '#d6dbe1',
  path: '#d2d7de',
  rail: '#a9b1bd',
  hwy: '#e8e0c2',
  hwyEdge: '#f4f0de',
  hwyLine: '#d5c27c',
  water: '#2f97bd',
  waterHi: '#63bad8',
  park: '#69a184',
  grass: '#6fa58a',
  farm: '#86ad98',
  wood: '#5a907a',
  wet: '#68a08f',
  sand: '#e2cd96',
  pitch: '#7cae8f',
  bld: '#a9b9d6',
  bldEdge: '#8e9fc2',
  bldShade: '#97a7c6',
  visit: '#7385af',
  visitEdge: '#5b6d9a',
  accent: '#e8458f',
  outside: '#1b2335', streetText: '#4f5a6b', streetHalo: '#e7eaee', waterText: '#eaf6fb', waterHalo: '#1f6f8e', poiHalo: '#f4f6f9', poiText: '#1c2433', rock: '#b7bdc6'
};

/* Paleta noturna: fundo quase preto, ruas cinza, prédios roxo-escuro (ícones e cores das missões continuam iguais) */
var NOITE = {
  out: '#0f131b', land: '#1d1f25', civic: '#212329', ind: '#202127', road: '#41444d', roadEdge: '#2c2e35', svc: '#363940',
  path: '#33363d', rail: '#4b4e57', hwy: '#6b6d72', hwyEdge: '#4a4c52', hwyLine: '#8f8c7c',
  water: '#2b3a46', waterHi: '#55707f', park: '#1f3b2c', grass: '#203a2d', farm: '#26352c', wood: '#1a3226', wet: '#1f3933', sand: '#3d3a30', pitch: '#22402f',
  bld: '#2c2850', bldEdge: '#3b3566', bldShade: '#1a1733', visit: '#4c4489', visitEdge: '#665cb0', accent: '#ff4fa3',
  outside: '#0c0f16', streetText: '#a3abba', streetHalo: '#1d1f25', waterText: '#a9c3d1', waterHalo: '#1d2a33', poiHalo: '#1d1f25', poiText: '#e8ebf2', rock: '#2d2f35'
};

/* Categorias dos pontos do OpenStreetMap */
var L_CLOTH = ['clothes', 'shoes', 'boutique', 'fashion', 'fashion_accessories', 'clothing_store', 'shoe'];
var L_MARKET = ['supermarket', 'convenience', 'greengrocer', 'grocery', 'butcher', 'deli', 'wholesale'];
var L_SHOP = ['shop', 'jewelry', 'gift', 'books', 'furniture', 'toys', 'mobile_phone', 'electronics', 'hardware', 'sports', 'department_store', 'cosmetics', 'optician', 'florist', 'music', 'art_supply', 'stationery'];
/* Novas categorias (OpenStreetMap) */
var L_NEW = {
  ev: ['charging_station'], atm: ['atm'], bakery: ['bakery'], icecream: ['ice_cream'], hair: ['hairdresser', 'beauty', 'barber'],
  carrepair: ['car_repair', 'tyres', 'car_parts'], carwash: ['car_wash'], post: ['post', 'post_office'], lottery: ['lottery'],
  school: ['school', 'college', 'university', 'kindergarten'], worship: ['place_of_worship'], police: ['police'],
  mall: ['mall'], pet: ['pet', 'veterinary'], bus: ['bus', 'bus_stop', 'bus_station'], pharmacy: ['pharmacy', 'chemist'],
  fuel: ['fuel'], hospital: ['hospital', 'clinic'], gym: ['fitness_centre', 'fitness'], bar: ['bar', 'pub', 'beer', 'biergarten', 'nightclub'],
  hotel: ['lodging', 'hotel', 'motel', 'hostel', 'guest_house'], parking: ['parking']
};
var NEW_GLYPH = { ev: 'bolt', atm: 'atm', bakery: 'bread', icecream: 'icecream', pizza: 'pizza', hair: 'scissors', carrepair: 'wrench', carwash: 'carwash', post: 'mail', lottery: 'clover', school: 'school', worship: 'worship', police: 'police', mall: 'mall', pet: 'paw', bus: 'bus', pharmacy: 'pharmacy', fuel: 'fuel', hospital: 'hospital', gym: 'gym', bar: 'bar', hotel: 'hotel', parking: 'parking' };
var L_FUN = {
  tree: ['park', 'garden', 'nature_reserve'],
  paw: ['zoo', 'aquarium'],
  film: ['cinema', 'theatre'],
  pin: ['bowling_alley'],
  fish: ['fishing'],
  ball: ['stadium', 'golf', 'miniature_golf', 'billiards', 'amusement_arcade', 'water_park', 'theme_park', 'escape_game', 'ice_rink', 'climbing', 'trampoline_park', 'karting']
};
var COR = { neutro: 'f4f6f9|1c2433', roupa: 'ee4f9b|ffffff', lazer: '8a4fd8|ffffff', policia: '2f6fd6|ffffff', eletrico: '1f9d6b|ffffff' };
var NEW_COR = { hair: COR.roupa, police: COR.policia, ev: COR.eletrico };
var POI_ICONS = {
  cloth: 'ic|' + COR.roupa + '|shirt|0', market: 'ic|' + COR.neutro + '|cart|0', cafe: 'ic|' + COR.neutro + '|cup|0',
  bank: 'ic|' + COR.neutro + '|bank|0', food: 'ic|' + COR.neutro + '|food|0', burger: 'ic|' + COR.neutro + '|burger|0',
  shop: 'ic|' + COR.neutro + '|bag|0'
};
Object.keys(NEW_GLYPH).forEach(function (k) { POI_ICONS[k] = 'ic|' + (NEW_COR[k] || COR.neutro) + '|' + NEW_GLYPH[k] + '|0'; });
Object.keys(L_FUN).forEach(function (g) { POI_ICONS['fun-' + g] = 'ic|' + COR.lazer + '|' + g + '|0'; });

var _has = function (L) { return ['any', ['in', ['get', 'class'], ['literal', L]], ['in', ['get', 'subclass'], ['literal', L]]]; };
var _pizza = ['all', _has(['restaurant', 'fast_food']), ['in', 'pizz', ['downcase', ['coalesce', ['get', 'name'], '']]]];
var POI_CAT = ['case', _pizza, 'pizza'].concat([].concat.apply([], Object.keys(L_NEW).map(function (k) { return [_has(L_NEW[k]), k]; }))).concat([
  _has(L_CLOTH), 'cloth',
  ['any', _has(L_MARKET), ['==', ['get', 'class'], 'grocery']], 'market',
  _has(['cafe']), 'cafe',
  _has(['bank']), 'bank',
  _has(['restaurant']), 'food',
  _has(['fast_food']), 'burger'
]).concat([].concat.apply([], Object.keys(L_FUN).map(function (g) { return [_has(L_FUN[g]), 'fun-' + g]; })))
 .concat([_has(L_SHOP), 'shop', '']);
var POI_ICON = ['match', POI_CAT].concat([].concat.apply([], Object.keys(POI_ICONS).map(function (k) { return [k, POI_ICONS[k]]; }))).concat(['']);


/* Categorias dos estabelecimentos da Overture Maps (texto da categoria principal) */
var OVW_NEW = {
  ev: ['ev_charging', 'charging_station'], atm: ['"atm"', '"atms"'], bakery: ['bakery', 'bakeries'], icecream: ['ice_cream', 'frozen_yogurt', 'gelato', 'acai'],
  pizza: ['pizza'], hair: ['hair_salon', 'hairdresser', 'hair_stylist', 'barber', 'beauty_salon', 'nail_salon'],
  carrepair: ['auto_repair', 'automotive_repair', 'car_repair', 'tire_', 'auto_body', 'body_shop', 'oil_change', 'auto_parts'], carwash: ['car_wash', 'auto_detailing'],
  post: ['post_office', 'postal_service', 'shipping_center'], lottery: ['lottery', 'lotteries'],
  police: ['police'], worship: ['church', 'place_of_worship', 'religious_organization', 'mosque', 'synagogue', 'temple', 'cathedral', 'spiritis'],
  mall: ['shopping_center', 'shopping_mall', 'outlet_mall'], pet: ['pet_store', 'pet_shop', 'pet_groom', 'veterinar', 'pet_service', 'pet_sitting', 'animal_hospital'],
  bus: ['bus_station', 'bus_stop', 'bus_terminal', 'transit_station'], pharmacy: ['pharmacy', 'drugstore', 'compounding'],
  fuel: ['gas_station', 'fuel_station', 'petrol'], hospital: ['hospital', 'emergency_room', 'urgent_care', 'medical_center'],
  gym: ['gym', 'fitness', 'crossfit', 'martial_arts', 'yoga_studio', 'pilates'], bar: ['"bar"', 'cocktail_bar', 'beer_bar', 'wine_bar', 'sports_bar', '"pub"', 'gastropub', 'night_club', 'nightclub', 'brewery', 'beer_garden', 'karaoke'],
  hotel: ['hotel', 'motel', 'hostel', '"inn"', 'bed_and_breakfast', 'resort', 'pousada', 'guest_house'], parking: ['parking'],
  school: ['school', 'college', 'university', 'kindergarten', 'educational_institution']
};
var OVW = {
  burger: ['fast_food', 'burger', 'hot_dog', 'fried_chicken'],
  cafe: ['cafe', 'coffee', 'tea_room', 'patisserie', 'donut', 'juice_bar'],
  food: ['restaurant', 'steakhouse', 'bistro', 'diner', 'eatery', 'food_court', 'pizzeria', 'churrascaria'],
  bank: ['"bank', '_bank"', 'banks', 'credit_union'],
  market: ['supermarket', 'grocery', 'convenience_store', 'butcher', 'greengrocer', 'fruits_and_vegetables', 'hypermarket', 'wholesale_store', 'farmers_market'],
  cloth: ['clothing', 'shoe_store', 'fashion', 'boutique', 'lingerie'],
  fun: { paw: ['zoo', 'aquarium'], film: ['movie_theater', 'cinema', 'theater', 'theatre'], pin: ['bowling'], fish: ['fishing'],
    ball: ['pool_hall', 'billiard', 'arcade', 'amusement_park', 'water_park', 'go_kart', 'escape_room', 'trampoline', 'stadium'] },
  shop: ['_store', 'shopping_center', 'boutique', 'department_store']
};
var _ovRaw = ['coalesce', ['get', 'taxonomy'], ['get', 'categories'], ['get', 'basic_category'], ''];
var _ovP = ['slice', _ovRaw, 0, ['case', ['>', ['index-of', 'altern', _ovRaw], -1], ['index-of', 'altern', _ovRaw], ['length', _ovRaw]]];
var _ovHas = function (L) { return ['any'].concat(L.map(function (w) { return ['in', w, ['var', 'p']]; })); };
var OV_CAT = ['let', 'p', _ovP, ['case'].concat([].concat.apply([], Object.keys(OVW_NEW).map(function (k) { return [_ovHas(OVW_NEW[k]), k]; }))).concat([
  _ovHas(OVW.burger), 'burger', _ovHas(OVW.cafe), 'cafe', _ovHas(OVW.food), 'food', _ovHas(OVW.bank), 'bank',
  _ovHas(OVW.market), 'market', _ovHas(OVW.cloth), 'cloth']).concat(
  [].concat.apply([], Object.keys(OVW.fun).map(function (g) { return [_ovHas(OVW.fun[g]), 'fun-' + g]; }))).concat([_ovHas(OVW.shop), 'shop', ''])];
var OV_ICON = ['match', OV_CAT].concat([].concat.apply([], Object.keys(POI_ICONS).map(function (k) { return [k, POI_ICONS[k]]; }))).concat(['']);

function poiCat(p) {
  var c = p['class'], s = p.subclass, h = function (L) { return L.indexOf(c) > -1 || L.indexOf(s) > -1; };
  if (h(['restaurant', 'fast_food']) && /pizz/i.test(p.name || '')) return 'pizza';
  for (var nk in L_NEW) if (h(L_NEW[nk])) return nk;
  if (h(L_CLOTH)) return 'cloth';
  if (h(L_MARKET) || c === 'grocery') return 'market';
  if (h(['cafe'])) return 'cafe';
  if (h(['bank'])) return 'bank';
  if (h(['restaurant'])) return 'food';
  if (h(['fast_food'])) return 'burger';
  for (var g in L_FUN) if (h(L_FUN[g])) return 'fun-' + g;
  return 'shop';
}

function buildStyle(C) {
  var EMPTY = { type: 'FeatureCollection', features: [] };
  var z = function () { return ['interpolate', ['exponential', 1.55], ['zoom']].concat([].slice.call(arguments)); };
  var cls = function (a) { return ['in', ['get', 'class'], ['literal', a]]; };
  var line = function (a) { return ['all', ['==', ['geometry-type'], 'LineString'], cls(a)]; };
  var nm = ['coalesce', ['get', 'name:pt'], ['get', 'name']];
  var round = { 'line-join': 'round', 'line-cap': 'round' };
  var T = 'transportation';

  var roads = [
    { id: 'svc', f: ['service', 'track'], min: 14, fill: C.svc, edge: C.roadEdge,
      w: z(14, 0.8, 16, 3, 18, 9), c: z(14, 1.6, 16, 5, 18, 12) },
    { id: 'minor', f: ['tertiary', 'minor'], min: 11, fill: C.road, edge: C.roadEdge,
      w: z(12, 0.6, 14, 2, 16, 6, 18, 16), c: z(12, 1.2, 14, 3.4, 16, 8.5, 18, 20) },
    { id: 'major', f: ['primary', 'secondary'], min: 8, fill: C.road, edge: C.roadEdge,
      w: z(10, 0.8, 13, 3, 16, 10, 18, 24), c: z(10, 1.4, 13, 4.5, 16, 13, 18, 29) },
    { id: 'hwy', f: ['motorway', 'trunk'], min: 6, fill: C.hwy, edge: C.hwyEdge,
      w: z(8, 1, 12, 3.5, 16, 16, 18, 36), c: z(8, 1.6, 12, 5, 16, 20, 18, 42) }
  ];
  var roadLayers = [];
  roads.forEach(function (r) {
    roadLayers.push({ id: r.id + '-case', type: 'line', source: 'om', 'source-layer': T, minzoom: r.min, filter: line(r.f), layout: round, paint: { 'line-color': r.edge, 'line-width': r.c } });
  });
  roads.forEach(function (r) {
    roadLayers.push({ id: r.id, type: 'line', source: 'om', 'source-layer': T, minzoom: r.min, filter: line(r.f), layout: round, paint: { 'line-color': r.fill, 'line-width': r.w } });
  });
  roadLayers.push({ id: 'hwy-lanes', type: 'line', source: 'om', 'source-layer': T, minzoom: 13, filter: line(['motorway', 'trunk']), layout: round,
    paint: { 'line-color': C.hwyLine, 'line-width': z(13, 0.6, 18, 1.6), 'line-gap-width': z(13, 1.2, 16, 7, 18, 15) } });

  return {
    version: 8,
    name: 'ViceMaps',
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      om: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
      visited: { type: 'geojson', data: EMPTY },
      mask: { type: 'geojson', data: EMPTY },
      route: { type: 'geojson', data: EMPTY },
      danger: { type: 'geojson', data: EMPTY },
      tour: { type: 'geojson', data: EMPTY },
      parks: { type: 'geojson', data: EMPTY },
      tasks: { type: 'geojson', data: EMPTY }, favs: { type: 'geojson', data: EMPTY }, meet: { type: 'geojson', data: EMPTY },
      acc: { type: 'geojson', data: EMPTY }
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': C.land } },
      { id: 'landcover', type: 'fill', source: 'om', 'source-layer': 'landcover',
        paint: { 'fill-antialias': false, 'fill-color': ['match', ['get', 'class'], 'wood', C.wood, 'grass', C.grass, 'farmland', C.farm, 'wetland', C.wet, 'sand', C.sand, 'rock', C.rock || '#b7bdc6', C.grass] } },
      { id: 'landuse', type: 'fill', source: 'om', 'source-layer': 'landuse',
        filter: cls(['cemetery', 'stadium', 'pitch', 'playground', 'industrial', 'railway', 'hospital', 'school', 'college', 'university', 'commercial', 'retail']),
        paint: { 'fill-color': ['match', ['get', 'class'], ['cemetery'], C.grass, ['stadium', 'pitch', 'playground'], C.pitch, ['industrial', 'railway'], C.ind, C.civic] } },
      { id: 'park', type: 'fill', source: 'om', 'source-layer': 'park', paint: { 'fill-color': C.park } },
      { id: 'water', type: 'fill', source: 'om', 'source-layer': 'water', filter: ['!=', ['get', 'brunnel'], 'tunnel'], paint: { 'fill-color': C.water } },
      { id: 'water-edge', type: 'line', source: 'om', 'source-layer': 'water', paint: { 'line-color': C.waterHi, 'line-width': z(10, 0.5, 16, 2.5), 'line-blur': 1 } },
      { id: 'waterway', type: 'line', source: 'om', 'source-layer': 'waterway', filter: ['!=', ['get', 'brunnel'], 'tunnel'], layout: round,
        paint: { 'line-color': C.water, 'line-width': z(10, 0.6, 14, 1.6, 18, 6) } },
      { id: 'aero-area', type: 'fill', source: 'om', 'source-layer': 'aeroway', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': C.svc } },
      { id: 'aero-line', type: 'line', source: 'om', 'source-layer': 'aeroway', filter: line(['runway', 'taxiway']),
        paint: { 'line-color': C.road, 'line-width': z(11, 1, 16, 30) } },
      { id: 'path', type: 'line', source: 'om', 'source-layer': T, minzoom: 15, filter: line(['path']),
        paint: { 'line-color': C.path, 'line-width': z(15, 1, 18, 2.5), 'line-dasharray': [2, 1.5] } },
      { id: 'rail', type: 'line', source: 'om', 'source-layer': T, minzoom: 11, filter: line(['rail', 'transit']),
        paint: { 'line-color': C.rail, 'line-width': z(11, 0.6, 16, 2), 'line-dasharray': [3, 2] } }
    ].concat(roadLayers).concat([
      { id: 'bld-shade', type: 'fill', source: 'om', 'source-layer': 'building', minzoom: 14,
        paint: { 'fill-color': C.bldShade, 'fill-translate': [1.2, 1.8], 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0, 15, 1] } },
      { id: 'bld', type: 'fill', source: 'om', 'source-layer': 'building', minzoom: 13,
        paint: { 'fill-color': C.bld, 'fill-outline-color': C.bldEdge, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 13, 0, 14.5, 1] } },
      { id: 'vis', type: 'fill', source: 'visited', paint: { 'fill-color': C.visit, 'fill-outline-color': C.visitEdge } },
      { id: 'danger', type: 'fill', source: 'danger',
        paint: { 'fill-color': '#c2213a', 'fill-opacity': ['coalesce', ['get', 'op'], 0.3] } },
      { id: 'danger-line', type: 'line', source: 'danger', layout: { 'line-join': 'miter' },
        paint: { 'line-color': '#e0313b', 'line-opacity': 0.95, 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1, 16, 2.2] } },
      { id: 'mask', type: 'fill', source: 'mask', paint: { 'fill-color': C.outside || '#1b2335', 'fill-opacity': 0.9 } },
      { id: 'mask-fade', type: 'line', source: 'mask', layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': C.outside || '#1b2335', 'line-opacity': 0.9, 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 16, 12, 30, 16, 44], 'line-blur': ['interpolate', ['linear'], ['zoom'], 6, 16, 12, 30, 16, 44] } },
      { id: 'acc', type: 'circle', source: 'acc',
        paint: { 'circle-color': '#5aa9ff', 'circle-opacity': 0.13, 'circle-stroke-color': '#5aa9ff', 'circle-stroke-opacity': 0.55, 'circle-stroke-width': 1.2,
          'circle-radius': ['interpolate', ['exponential', 2], ['zoom'], 0, ['*', ['get', 'r'], 1.4147e-5], 22, ['*', ['get', 'r'], 59.34]], 'circle-pitch-alignment': 'map' } },
      { id: 'route-case', type: 'line', source: 'route', layout: round, paint: { 'line-color': '#ffffff', 'line-width': z(10, 5, 16, 12, 18, 18) } },
      { id: 'route', type: 'line', source: 'route', layout: round, paint: { 'line-color': C.accent, 'line-width': z(10, 3, 16, 8, 18, 13) } },
      { id: 'street-name', type: 'symbol', source: 'om', 'source-layer': 'transportation_name', minzoom: 14,
        layout: { 'symbol-placement': 'line', 'text-field': nm, 'text-font': ['Noto Sans Regular'], 'text-size': z(14, 10, 18, 13), 'text-max-angle': 30 },
        paint: { 'text-color': C.streetText || '#4f5a6b', 'text-halo-color': C.streetHalo || '#e7eaee', 'text-halo-width': 1.4 } },
      { id: 'water-name', type: 'symbol', source: 'om', 'source-layer': 'water_name', minzoom: 12,
        layout: { 'text-field': nm, 'text-font': ['Noto Sans Italic'], 'text-size': 12 },
        paint: { 'text-color': C.waterText || '#eaf6fb', 'text-halo-color': C.waterHalo || '#1f6f8e', 'text-halo-width': 1 } },
      { id: 'poi', type: 'symbol', source: 'om', 'source-layer': 'poi', minzoom: 14, filter: ['!=', POI_ICON, ''],
        layout: {
          'icon-image': ['step', ['zoom'], ['match', POI_CAT, ['shop', 'bus', 'parking', 'atm'], '', POI_ICON], 16, POI_ICON], 'icon-anchor': 'bottom', 'icon-size': ['interpolate', ['linear'], ['zoom'], 14, 0.72, 17, 1],
          'icon-padding': 7, 'symbol-sort-key': ['coalesce', ['get', 'rank'], 99],
          'text-field': ['step', ['zoom'], '', 17, nm], 'text-font': ['Noto Sans Bold'], 'text-size': 11,
          'text-anchor': 'top', 'text-offset': [0, 0.3], 'text-optional': true, 'text-max-width': 9
        },
        paint: { 'text-color': C.poiText || '#1c2433', 'text-halo-color': C.poiHalo || '#f4f6f9', 'text-halo-width': 1.5 } },
      { id: 'parks', type: 'symbol', source: 'parks', minzoom: 12.5, filter: ['step', ['zoom'], ['>=', ['get', 'a'], 20000], 16, true],
        layout: { 'icon-image': 'ic|8a4fd8|ffffff|tree|0', 'icon-anchor': 'bottom', 'icon-size': ['interpolate', ['linear'], ['zoom'], 12.5, 0.6, 16, 0.95], 'icon-padding': 4,
          'symbol-sort-key': ['-', 0, ['get', 'a']],
          'text-field': ['step', ['zoom'], '', 15.5, ['get', 'n']], 'text-font': ['Noto Sans Bold'], 'text-size': 11, 'text-anchor': 'top', 'text-offset': [0, 0.3], 'text-optional': true, 'text-max-width': 9 },
        paint: { 'text-color': '#efe6ff', 'text-halo-color': 'rgba(26,34,50,0.9)', 'text-halo-width': 1.5 } },
      { id: 'tour', type: 'symbol', source: 'tour', minzoom: 10.5,
        layout: { 'icon-image': ['get', 'icon'], 'icon-anchor': 'bottom', 'icon-allow-overlap': true, 'icon-size': ['interpolate', ['linear'], ['zoom'], 10.5, 0.7, 15, 1.05],
          'text-field': ['step', ['zoom'], '', 14, ['get', 'n']], 'text-font': ['Noto Sans Bold'], 'text-size': 11, 'text-anchor': 'top', 'text-offset': [0, 0.3], 'text-optional': true, 'text-max-width': 9 },
        paint: { 'text-color': '#fff4c8', 'text-halo-color': 'rgba(26,34,50,0.9)', 'text-halo-width': 1.6 } },
      { id: 'hood', type: 'symbol', source: 'om', 'source-layer': 'place', minzoom: 11.5, maxzoom: 16.5, filter: cls(['suburb', 'neighbourhood', 'quarter']),
        layout: { 'text-field': ['upcase', nm], 'text-font': ['Noto Sans Bold'], 'text-size': z(11.5, 11, 14, 15, 16, 19), 'text-letter-spacing': 0.04, 'text-max-width': 8 },
        paint: { 'text-color': '#ffffff', 'text-halo-color': 'rgba(26,34,50,0.85)', 'text-halo-width': 1.8, 'text-halo-blur': 0.6 } },
      { id: 'city', type: 'symbol', source: 'om', 'source-layer': 'place', maxzoom: 12.5, filter: cls(['city', 'town']),
        layout: { 'text-field': ['upcase', nm], 'text-font': ['Noto Sans Regular'], 'text-size': z(9, 16, 12, 30), 'text-letter-spacing': 0.35 },
        paint: { 'text-color': '#ffffff', 'text-halo-color': 'rgba(26,34,50,0.45)', 'text-halo-width': 1.2, 'text-halo-blur': 1.2 } },
      { id: 'favs', type: 'symbol', source: 'favs', minzoom: 11,
        layout: { 'icon-image': ['get', 'icon'], 'icon-anchor': 'bottom', 'icon-allow-overlap': true, 'icon-size': ['interpolate', ['linear'], ['zoom'], 11, 0.75, 15, 1.05],
          'text-field': ['step', ['zoom'], '', 15, ['get', 'n']], 'text-font': ['Noto Sans Bold'], 'text-size': 11, 'text-anchor': 'top', 'text-offset': [0, 0.3], 'text-optional': true, 'text-max-width': 9 },
        paint: { 'text-color': '#ffffff', 'text-halo-color': '#178f82', 'text-halo-width': 1.6 } },
      { id: 'meet', type: 'symbol', source: 'meet',
        layout: { 'icon-image': 'ic|ffffff|e8458f|flag|0', 'icon-anchor': 'bottom', 'icon-allow-overlap': true, 'icon-size': ['interpolate', ['linear'], ['zoom'], 6, 0.9, 15, 1.15],
          'text-field': ['step', ['zoom'], '', 13, 'Encontro'], 'text-font': ['Noto Sans Bold'], 'text-size': 11, 'text-anchor': 'top', 'text-offset': [0, 0.3], 'text-optional': true },
        paint: { 'text-color': '#ffffff', 'text-halo-color': '#e8458f', 'text-halo-width': 1.6 } },
      { id: 'tasks', type: 'symbol', source: 'tasks',
        layout: { 'icon-image': ['get', 'icon'], 'icon-anchor': 'bottom', 'icon-allow-overlap': true, 'icon-ignore-placement': false, 'symbol-z-order': 'source', 'symbol-sort-key': ['get', 'sort'], 'icon-size': ['interpolate', ['linear'], ['zoom'], 6, 0.85, 10, 0.92, 15, 1.12],
          'text-field': ['step', ['zoom'], '', 15.5, ['get', 'title']], 'text-font': ['Noto Sans Bold'], 'text-size': 11, 'text-anchor': 'top', 'text-offset': [0, 0.3], 'text-optional': true, 'text-max-width': 9, 'text-allow-overlap': false },
        paint: { 'icon-opacity': ['case', ['==', ['get', 'exp'], 1], 0.55, 1], 'text-color': '#ffffff', 'text-halo-color': 'rgba(26,34,50,0.9)', 'text-halo-width': 1.6 } }
    ])
  };
}
