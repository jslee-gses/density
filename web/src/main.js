import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import './style.css';
import { ColumnLayer } from './columns.js';
import { rasterSource } from './raster.js';
import { css, cellFor } from './scale.js';
import { BOUNDS, cityHTML, family, parse, search, searchIndex, nf, people } from './city.js';

maplibregl.setWorkerUrl(workerUrl);
const $ = s => document.querySelector(s);
const BASE = import.meta.env.BASE_URL + 'data/';
const json = async u => { const r = await fetch(u); if (!r.ok) throw new Error(`${u} ${r.status}`); return r.json(); };
const params = new URLSearchParams(location.search);
const GRIDS = ['ghs', 'wup', 'efua'];
const state = {
  // mask=efua는 이전 주소 형식
  grid: params.get('mask') === 'efua' ? 'efua' : GRIDS.includes(params.get('grid')) ? params.get('grid') : 'ghs',
  form: params.get('form') === '2d' ? '2d' : '3d',
  bounds: new Set((params.get('bounds') ?? 'efua').split(',').filter(b => b in BOUNDS)),
  city: null,
};

const [meta, world, doc] = await Promise.all([
  json(BASE + 'meta.json'), import('./basemap.json').then(m => m.default), json(BASE + 'cities.json')]);
const sets = parse(doc), index = searchIndex(sets);
const byId = Object.fromEntries(Object.keys(BOUNDS).map(b => [b, new Map(sets[b].map(c => [c.id, c]))]));
const KEYS = Object.keys(BOUNDS), COLOR = { efua: '#ff8f3d', wup: '#a78bff', uc: '#ffe96b' }, EMPTY = { type: 'FeatureCollection', features: [] };
const raster = rasterSource(BASE);
maplibregl.addProtocol('density', raster.protocol);

const cities = { type: 'FeatureCollection', features: sets.efua.filter(c => c.pop_ghs > 3e5).map(c => ({
  type: 'Feature', properties: { id: c.id, name: c.name.replace(/ \[.*/, ''), pop: c.pop_ghs }, geometry: { type: 'Point', coordinates: [c.lon, c.lat] } })) };

const map = new maplibregl.Map({
  container: 'map', center: [100, 20], zoom: innerWidth < 700 ? 1 : 2.25, pitch: 22, minZoom: .4, maxZoom: 11.5, maxPitch: 75, hash: true,
  attributionControl: false,
  style: {
    version: 8, projection: { type: 'globe' },
    sky: { 'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, .7, 6, 0] },
    sources: {
      land: { type: 'geojson', data: world.land },
      borders: { type: 'geojson', data: world.borders },
      cities: { type: 'geojson', data: cities },
      ...Object.fromEntries(KEYS.map(b => ['b-' + b, { type: 'geojson', data: EMPTY, tolerance: .2 }])),
      ...Object.fromEntries(GRIDS.map(g => ['grid-' + g, { type: 'raster', tiles: [`density://${g}/{z}/{x}/{y}`], tileSize: 256, maxzoom: 7 }])),
    },
    layers: [
      { id: 'sea', type: 'background', paint: { 'background-color': '#0c1a24' } },
      { id: 'land', type: 'fill', source: 'land', paint: { 'fill-color': '#1e2c36' } },
      ...GRIDS.map(g => ({ id: 'grid-' + g, type: 'raster', source: 'grid-' + g, layout: { visibility: 'none' }, paint: { 'raster-resampling': 'nearest', 'raster-fade-duration': 0 } })),
      { id: 'borders', type: 'line', source: 'borders', paint: { 'line-color': '#5b6f7c', 'line-width': .7, 'line-opacity': .7 } },
      ...KEYS.map(b => ({ id: 'hit-' + b, type: 'fill', source: 'b-' + b, minzoom: 3, paint: { 'fill-opacity': 0 } })),
      ...KEYS.map(b => ({ id: 'line-' + b, type: 'line', source: 'b-' + b, minzoom: 4, paint: { 'line-color': COLOR[b], ...(b === 'uc' && { 'line-dasharray': [3, 2] }),
        'line-width': ['interpolate', ['linear'], ['zoom'], 4, .5, 8, 1.6], 'line-opacity': ['interpolate', ['linear'], ['zoom'], 4, .4, 7, .95] } })),
      ...KEYS.map(b => ({ id: 'sel-' + b, type: 'line', source: 'b-' + b, filter: ['==', ['get', 'id'], -1], paint: { 'line-color': COLOR[b], 'line-width': 3.2, ...(b === 'uc' && { 'line-dasharray': [3, 1.6] }) } })),
      { id: 'labels', type: 'symbol', source: 'cities', minzoom: 3.2,
        filter: ['>=', ['get', 'pop'], ['step', ['zoom'], 8e6, 4.5, 3e6, 6, 1e6, 7, 3e5]],
        layout: { 'text-field': ['get', 'name'], 'text-font': ['Pretendard Variable', 'sans-serif'], 'text-size': 13, 'symbol-sort-key': ['-', 0, ['get', 'pop']], 'text-padding': 6 },
        paint: { 'text-color': '#fff', 'text-halo-color': '#0a1218', 'text-halo-width': 1.6 } },
    ],
  },
});
map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right');
map.on('error', e => console.error(e.error?.message ?? e));

const columns = new ColumnLayer(meta, BASE);
// 타일 값은 ±3% 근사라 유효숫자 두 자리만 보여준다.
const approx = d => d < 1 ? '0' : `약 ${nf(+d.toPrecision(2))}`;
const use2d = () => state.form === '2d' || map.getZoom() >= 6.5;

const loaded = new Set();
/** 경계 도형은 처음 쓸 때 받는다. */
function loadBound(b) {
  if (loaded.has(b)) return;
  loaded.add(b);
  map.getSource('b-' + b).setData(new URL(`${BASE}${b}.geojson`, location.href).href);
}

function apply() {
  columns.mode = state.grid === 'wup' ? 1 : 0;
  columns.visible = state.form === '3d';
  columns.masked = state.grid === 'efua';
  for (const g of GRIDS) {
    const v = g === state.grid && use2d() ? 'visible' : 'none';
    if (map.getLayoutProperty('grid-' + g, 'visibility') !== v) map.setLayoutProperty('grid-' + g, 'visibility', v);
  }
  for (const b of KEYS) {
    const on = state.bounds.has(b);
    if (on) loadBound(b);
    for (const l of ['line-', 'hit-']) map.setLayoutProperty(l + b, 'visibility', on ? 'visible' : 'none');
  }
  if (state.city) renderCity();
  map.triggerRepaint();
  legend();
  const u = new URL(location.href);
  u.searchParams.set('grid', state.grid); u.searchParams.set('form', state.form);
  u.searchParams.set('bounds', KEYS.filter(b => state.bounds.has(b)).join(','));
  u.searchParams.delete('mask');
  history.replaceState(history.state, '', u);
}
function legend() {
  const col = state.form === '3d' && map.getZoom() < 6.85;
  $('#lcell').textContent = col ? `약 ${cellFor(map.getZoom())}km 셀` : map.getZoom() < 6 ? '주변 평균' : '1km 셀';
  $('#lnote').textContent = col ? '높이는 밀도에 비례하고, 색은 로그 척도입니다.' : '색은 로그 척도입니다.';
  const world = meta.totals, inside = meta.totals_efua.ghs;
  $('#total').textContent = state.grid === 'efua' ? `eFUA 안 ${people(inside)} 명, 세계의 ${(inside / world.ghs * 100).toFixed(0)}%` : `2025년 세계 ${people(world[state.grid])} 명`;
  $('#hint').hidden = map.getZoom() >= 4 || !state.bounds.size;
}

function renderCity() {
  $('#city').innerHTML = cityHTML(sets, state.city, state.grid);
  $('#city .x').onclick = () => select(null);
}
function select(c, fly) {
  state.city = c;
  const f = c && family(sets, c);
  for (const b of KEYS) {
    if (f?.[b]) loadBound(b);
    map.setFilter('sel-' + b, ['==', ['get', 'id'], f?.[b]?.id ?? -1]);
  }
  $('#city').hidden = !c;
  document.body.classList.toggle('has-city', !!c);
  if (!c) return;
  renderCity();
  if (fly) {
    const km = Math.sqrt(Math.max(...KEYS.map(b => f[b]?.area ?? 0)));
    map.flyTo({ center: [c.lon, c.lat], zoom: Math.min(9.5, Math.max(6.9, 14.3 - Math.log2(km))), pitch: 0, duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 2200 });
  }
}

$('#lname').textContent = '인구밀도, 명/km²';
$('#ramp').style.background = css();
$('#ticks').innerHTML = [['1', 0], ['10', 21.3], ['100', 42.6], ['1,000', 63.8], ['1만', 85.1]].map(([t, p]) => `<span style="left:${p}%">${t}</span>`).join('');

map.on('load', () => {
  map.addLayer(columns, 'hit-efua');
  for (const [name, key] of [['grid', 'grid'], ['form', 'form']]) for (const i of document.getElementsByName(name)) {
    i.checked = i.value === state[key];
    i.onchange = () => { state[key] = i.value; apply(); };
  }
  for (const i of document.getElementsByName('bound')) {
    i.checked = state.bounds.has(i.value);
    i.onchange = () => { state.bounds[i.checked ? 'add' : 'delete'](i.value); apply(); };
  }
  map.on('zoom', () => { if ((map.getLayoutProperty('grid-' + state.grid, 'visibility') === 'visible') !== use2d()) apply(); else legend(); });
  map.on('click', e => {
    // 겹친 경계에서는 좁은 쪽을 먼저 고른다.
    const at = l => map.queryRenderedFeatures(e.point, { layers: [l] })[0];
    const label = at('labels');
    if (label) return select(byId.efua.get(label.properties.id));
    const hits = KEYS.filter(b => state.bounds.has(b)).map(b => { const h = at('hit-' + b); return h && byId[b].get(h.properties.id); }).filter(Boolean);
    select(hits.sort((a, b) => a.area - b.area)[0] ?? null);
  });
  let token = 0;
  map.on('mousemove', async e => {
    const my = ++token, tip = $('#tip');
    if (map.getZoom() < 6 || !use2d()) { tip.hidden = true; return; }
    const [g, w, inside] = await raster.at(e.lngLat.lng, e.lngLat.lat).catch(() => [0, 0, false]);
    if (my !== token) return;
    tip.hidden = !(g || w) || (state.grid === 'efua' && !inside);
    tip.innerHTML = `<b>1km 셀</b><span>GHS-POP ${approx(g)}</span><span>GHS-WUP ${approx(w)}</span>`;
    tip.style.transform = `translate(${Math.min(e.point.x + 14, innerWidth - 170)}px,${Math.min(e.point.y + 14, innerHeight - 90)}px)`;
  });
  map.getCanvas().addEventListener('mouseleave', () => { token++; $('#tip').hidden = true; });
  apply();
});

const q = $('#q'), hits = $('#hits');
q.oninput = () => {
  const r = search(index, q.value);
  hits.hidden = !q.value.trim();
  hits.innerHTML = '';
  if (!r.length) hits.innerHTML = '<li class="none">일치하는 도시가 없습니다.</li>';
  for (const { c, via } of r) {
    const li = document.createElement('li'), b = document.createElement('button');
    b.textContent = via ? `${via} (${c.title})` : c.title; b.append(Object.assign(document.createElement('small'), { textContent: `${c.country} ${people(c.pop_ghs)}` }));
    b.onclick = () => { hits.hidden = true; q.value = ''; select(c, true); };
    li.append(b); hits.append(li);
  }
};
q.onkeydown = e => { if (e.key === 'Enter') hits.querySelector('button')?.click(); if (e.key === 'Escape') { q.value = ''; hits.hidden = true; } };
$('#aboutBtn').onclick = () => $('#about').showModal();
window.__globe = { map, columns, select, sets };
