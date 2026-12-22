import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import './style.css';
import { feature, mesh } from 'topojson-client';
import { ColumnLayer } from './columns.js';
import { rasterSource } from './raster.js';
import { css, cellFor } from './scale.js';
import { cityHTML, search, fold, nf, people } from './city.js';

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
};

const [meta, world, efua] = await Promise.all([
  json(BASE + 'meta.json'), import('world-atlas/countries-50m.json').then(m => m.default), json(BASE + 'efua.json')]);
for (const c of efua) c.key = fold(c.name);
const byId = new Map(efua.map(c => [c.id, c]));
const raster = rasterSource(BASE);
maplibregl.addProtocol('density', raster.protocol);

const cities = { type: 'FeatureCollection', features: efua.filter(c => c.ghs > 3e5).map(c => ({
  type: 'Feature', properties: { id: c.id, name: c.name.replace(/ \[.*/, ''), pop: c.ghs }, geometry: { type: 'Point', coordinates: [c.lon, c.lat] } })) };

const map = new maplibregl.Map({
  container: 'map', center: [100, 20], zoom: innerWidth < 700 ? 1 : 2.25, pitch: 22, minZoom: .4, maxZoom: 11.5, maxPitch: 75, hash: true,
  attributionControl: false,
  style: {
    version: 8, projection: { type: 'globe' },
    sky: { 'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, .7, 6, 0] },
    sources: {
      land: { type: 'geojson', data: feature(world, world.objects.land) },
      borders: { type: 'geojson', data: mesh(world, world.objects.countries, (a, b) => a !== b) },
      cities: { type: 'geojson', data: cities },
      efua: { type: 'geojson', data: BASE + 'efua.geojson', tolerance: .2 },
      ...Object.fromEntries(GRIDS.map(g => ['grid-' + g, { type: 'raster', tiles: [`density://${g}/{z}/{x}/{y}`], tileSize: 256, maxzoom: 7 }])),
    },
    layers: [
      { id: 'sea', type: 'background', paint: { 'background-color': '#0c1a24' } },
      { id: 'land', type: 'fill', source: 'land', paint: { 'fill-color': '#1e2c36' } },
      ...GRIDS.map(g => ({ id: 'grid-' + g, type: 'raster', source: 'grid-' + g, layout: { visibility: 'none' }, paint: { 'raster-resampling': 'nearest', 'raster-fade-duration': 0 } })),
      { id: 'borders', type: 'line', source: 'borders', paint: { 'line-color': '#5b6f7c', 'line-width': .7, 'line-opacity': .7 } },
      { id: 'efua-hit', type: 'fill', source: 'efua', minzoom: 3, paint: { 'fill-opacity': 0 } },
      { id: 'efua-line', type: 'line', source: 'efua', minzoom: 4, paint: { 'line-color': '#ffb27a', 'line-width': ['interpolate', ['linear'], ['zoom'], 4, .4, 8, 1.4], 'line-opacity': ['interpolate', ['linear'], ['zoom'], 4, .3, 7, .9] } },
      { id: 'efua-sel', type: 'line', source: 'efua', filter: ['==', ['get', 'id'], -1], paint: { 'line-color': '#fff', 'line-width': 2.5 } },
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
const use2d = () => state.form === '2d' || map.getZoom() >= 6.5;

function apply() {
  columns.mode = state.grid === 'wup' ? 1 : 0;
  columns.visible = state.form === '3d';
  columns.masked = state.grid === 'efua';
  for (const g of GRIDS) {
    const v = g === state.grid && use2d() ? 'visible' : 'none';
    if (map.getLayoutProperty('grid-' + g, 'visibility') !== v) map.setLayoutProperty('grid-' + g, 'visibility', v);
  }
  for (const l of ['efua-line', 'efua-hit']) map.setLayoutProperty(l, 'visibility', $('#efua').checked ? 'visible' : 'none');
  map.triggerRepaint();
  legend();
  const u = new URL(location.href);
  u.searchParams.set('grid', state.grid); u.searchParams.set('form', state.form);
  u.searchParams.delete('mask');
  history.replaceState(history.state, '', u);
}
function legend() {
  const col = state.form === '3d' && map.getZoom() < 6.85;
  $('#lcell').textContent = col ? `약 ${cellFor(map.getZoom())}km 셀` : map.getZoom() < 6 ? '주변 평균' : '1km 셀';
  $('#lnote').textContent = col ? '높이는 밀도에 비례하고, 색은 로그 척도입니다.' : '색은 로그 척도입니다.';
  const world = meta.totals, inside = meta.totals_efua.ghs;
  $('#total').textContent = state.grid === 'efua' ? `eFUA 안 ${people(inside)} 명, 세계의 ${(inside / world.ghs * 100).toFixed(0)}%` : `2025년 세계 ${people(world[state.grid])} 명`;
  $('#efuaHint').textContent = map.getZoom() < 4 ? '확대하면 표시' : '2015년 기준';
}

function select(c, fly) {
  map.setFilter('efua-sel', ['==', ['get', 'id'], c ? c.id : -1]);
  $('#city').hidden = !c;
  document.body.classList.toggle('has-city', !!c);
  if (!c) return;
  $('#city').innerHTML = cityHTML(c);
  $('#city .x').onclick = () => select(null);
  if (fly) map.flyTo({ center: [c.lon, c.lat], zoom: Math.min(9, Math.max(6.9, 11.8 - Math.log2(Math.sqrt(c.area)) / 1.4)), pitch: 0, duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 2200 });
}

$('#lname').textContent = '인구밀도, 명/km²';
$('#ramp').style.background = css();
$('#ticks').innerHTML = [['1', 0], ['10', 21.3], ['100', 42.6], ['1,000', 63.8], ['1만', 85.1]].map(([t, p]) => `<span style="left:${p}%">${t}</span>`).join('');

map.on('load', () => {
  map.addLayer(columns, 'efua-line');
  for (const [name, key] of [['grid', 'grid'], ['form', 'form']]) for (const i of document.getElementsByName(name)) {
    i.checked = i.value === state[key];
    i.onchange = () => { state[key] = i.value; apply(); };
  }
  $('#efua').onchange = apply;
  map.on('zoom', () => { if ((map.getLayoutProperty('grid-' + state.grid, 'visibility') === 'visible') !== use2d()) apply(); else legend(); });
  map.on('click', e => {
    const hit = map.queryRenderedFeatures(e.point, { layers: ['labels', 'efua-hit'].filter(l => map.getLayoutProperty(l, 'visibility') !== 'none') })[0];
    select(hit ? byId.get(hit.properties.id) : null);
  });
  let token = 0;
  map.on('mousemove', async e => {
    const my = ++token, tip = $('#tip');
    if (map.getZoom() < 6 || !use2d()) { tip.hidden = true; return; }
    const [g, w, inside] = await raster.at(e.lngLat.lng, e.lngLat.lat).catch(() => [0, 0, false]);
    if (my !== token) return;
    tip.hidden = !(g || w) || (state.grid === 'efua' && !inside);
    tip.innerHTML = `<b>1km 셀</b><span>GHS-POP ${nf(g)}</span><span>GHS-WUP ${nf(w)}</span>`;
    tip.style.transform = `translate(${Math.min(e.point.x + 14, innerWidth - 170)}px,${Math.min(e.point.y + 14, innerHeight - 90)}px)`;
  });
  map.getCanvas().addEventListener('mouseleave', () => { token++; $('#tip').hidden = true; });
  apply();
});

const q = $('#q'), hits = $('#hits');
q.oninput = () => {
  const r = search(efua, q.value);
  hits.hidden = !q.value.trim();
  hits.innerHTML = '';
  if (!r.length) hits.innerHTML = '<li class="none">일치하는 도시권이 없습니다. 주변 대도시권에 포함되었을 수 있습니다.</li>';
  for (const c of r) {
    const li = document.createElement('li'), b = document.createElement('button');
    b.textContent = c.name; b.append(Object.assign(document.createElement('small'), { textContent: `${c.country} ${people(c.ghs)}` }));
    b.onclick = () => { hits.hidden = true; q.value = ''; select(c, true); };
    li.append(b); hits.append(li);
  }
};
q.onkeydown = e => { if (e.key === 'Enter') hits.querySelector('button')?.click(); if (e.key === 'Escape') { q.value = ''; hits.hidden = true; } };
$('#aboutBtn').onclick = () => $('#about').showModal();
window.__globe = { map, columns, select, efua };
