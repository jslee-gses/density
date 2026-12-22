import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import './style.css';
import { ColumnLayer } from './columns.js';
import { rasterSource } from './raster.js';
import { css, cellFor } from './scale.js';
import { METRICS, NOW, cityDots, fillColor, legendHTML, nationHTML, parseNations, rankHTML, trend } from './nation.js';
import { bindChart, lineChart } from './chart.js';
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
  view: params.get('view') === 'nation' ? 'nation' : 'city',
  metric: params.get('metric') in METRICS ? params.get('metric') : 'share',
  nb: params.get('nb') in BOUNDS ? params.get('nb') : 'efua',
  ng: params.get('ng') === 'wup' ? 'wup' : 'ghs',
  year: +params.get('year') || NOW, cmp: undefined, nation: null, rank: innerWidth > 760,
};

const [meta, world, doc] = await Promise.all([
  json(BASE + 'meta.json'), import('./basemap.json').then(m => m.default), json(BASE + 'cities.json')]);
let N = null;                          // 국가 자료는 국가 화면을 처음 열 때 받는다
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
      nations: { type: 'geojson', data: EMPTY, tolerance: .2 },
      dots: { type: 'geojson', data: EMPTY },
      borders: { type: 'geojson', data: world.borders },
      cities: { type: 'geojson', data: cities },
      ...Object.fromEntries(KEYS.map(b => ['b-' + b, { type: 'geojson', data: EMPTY, tolerance: .2 }])),
      ...Object.fromEntries(GRIDS.map(g => ['grid-' + g, { type: 'raster', tiles: [`density://${g}/{z}/{x}/{y}`], tileSize: 256, maxzoom: 7 }])),
    },
    layers: [
      { id: 'sea', type: 'background', paint: { 'background-color': '#0c1a24' } },
      { id: 'land', type: 'fill', source: 'land', paint: { 'fill-color': '#1e2c36' } },
      ...GRIDS.map(g => ({ id: 'grid-' + g, type: 'raster', source: 'grid-' + g, layout: { visibility: 'none' }, paint: { 'raster-resampling': 'nearest', 'raster-fade-duration': 0 } })),
      { id: 'nations', type: 'fill', source: 'nations', layout: { visibility: 'none' }, paint: { 'fill-color': '#2a333a' } },
      { id: 'borders', type: 'line', source: 'borders', paint: { 'line-color': '#5b6f7c', 'line-width': .7, 'line-opacity': .7 } },
      ...KEYS.map(b => ({ id: 'hit-' + b, type: 'fill', source: 'b-' + b, minzoom: 3, paint: { 'fill-opacity': 0 } })),
      ...KEYS.map(b => ({ id: 'line-' + b, type: 'line', source: 'b-' + b, minzoom: 4, paint: { 'line-color': COLOR[b], ...(b === 'uc' && { 'line-dasharray': [3, 2] }),
        'line-width': ['interpolate', ['linear'], ['zoom'], 4, .5, 8, 1.6], 'line-opacity': ['interpolate', ['linear'], ['zoom'], 4, .4, 7, .95] } })),
      ...KEYS.map(b => ({ id: 'sel-' + b, type: 'line', source: 'b-' + b, filter: ['==', ['get', 'id'], -1], paint: { 'line-color': COLOR[b], 'line-width': 3.2, ...(b === 'uc' && { 'line-dasharray': [3, 1.6] }) } })),
      { id: 'nation-sel', type: 'line', source: 'nations', filter: ['==', ['get', 'i'], -1], layout: { visibility: 'none' }, paint: { 'line-color': '#fff', 'line-width': 2.2 } },
      { id: 'dots', type: 'circle', source: 'dots', layout: { visibility: 'none' }, paint: { 'circle-color': '#ff8f3d', 'circle-opacity': .75, 'circle-stroke-color': '#0a1218', 'circle-stroke-width': 1.5,
        'circle-radius': ['*', .007, ['sqrt', ['get', 'pop']]] } },
      { id: 'dot-labels', type: 'symbol', source: 'dots', layout: { visibility: 'none', 'text-field': ['get', 'name'], 'text-font': ['Pretendard Variable', 'sans-serif'], 'text-size': 13, 'symbol-sort-key': ['-', 0, ['get', 'pop']],
        'text-variable-anchor': ['left', 'right', 'top', 'bottom'], 'text-radial-offset': ['interpolate', ['linear'], ['get', 'pop'], 5e4, .5, 4e6, 1.2, 4e7, 3.4], 'text-justify': 'auto' },
        paint: { 'text-color': '#fff', 'text-halo-color': '#0a1218', 'text-halo-width': 1.6 } },
      { id: 'labels', type: 'symbol', source: 'cities', minzoom: 3.2,
        filter: ['>=', ['get', 'pop'], ['step', ['zoom'], 8e6, 4.5, 3e6, 6, 1e6, 7, 3e5]],
        layout: { 'text-field': ['get', 'name'], 'text-font': ['Pretendard Variable', 'sans-serif'], 'text-size': 13, 'symbol-sort-key': ['-', 0, ['get', 'pop']], 'text-padding': 6 },
        paint: { 'text-color': '#fff', 'text-halo-color': '#0a1218', 'text-halo-width': 1.6 } },
    ],
  },
});
map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right');
map.on('error', e => console.error(e.error?.message ?? e));

const TICKS = [['1', 0], ['10', 21.3], ['100', 42.6], ['1,000', 63.8], ['1만', 85.1]].map(([t, p]) => `<span style="left:${p}%">${t}</span>`).join('');
const columns = new ColumnLayer(meta, BASE);
// 타일 값은 ±3% 근사라 유효숫자 두 자리만 보여준다.
const approx = d => d < 1 ? '0' : `약 ${nf(+d.toPrecision(2))}`;
const isCity = () => state.view === 'city';
const use2d = () => state.form === '2d' || map.getZoom() >= 6.5;

const loaded = new Set();
/** 경계 도형은 처음 쓸 때 받는다. */
function loadBound(b) {
  if (loaded.has(b)) return;
  loaded.add(b);
  map.getSource('b-' + b).setData(new URL(`${BASE}${b}.geojson`, location.href).href);
}

let kept = null;
function apply() {
  const nation = !isCity();
  $('#nationCtl').hidden = !nation; $('#cityCtl').hidden = nation;
  if (nation && !N) loadNations();
  if (N && !N.years.includes(state.year)) state.year = NOW;
  if (state.metric === 'half') state.year = NOW;
  const past = nation && state.year !== NOW;
  // 과거 연도는 도시중심부·GHS-POP만 있으므로 잠시 바꾸고, 2025년으로 돌아오면 되돌린다.
  if (past) { kept ??= [state.nb, state.ng]; state.nb = 'uc'; state.ng = 'ghs'; } else if (kept) { [state.nb, state.ng] = kept; kept = null; }
  for (const n of ['nb', 'ng', 'metric']) for (const i of document.getElementsByName(n)) i.checked = i.value === state[n];
  $('#yearSet').disabled = state.metric === 'half' || !N; $('#ngSet').disabled = past;
  $('#yearOut').textContent = state.year;
  if (N) $('#year').value = N.years.indexOf(state.year);
  $('#yearNote').textContent = state.metric === 'half' ? '이 지표는 2025년만 있습니다.' : past ? 'GHSL 도시중심부와 GHS-POP으로만 볼 수 있습니다.' : '';
  columns.mode = state.grid === 'wup' ? 1 : 0;
  columns.visible = !nation && state.form === '3d';
  columns.masked = state.grid === 'efua';
  for (const g of GRIDS) {
    const v = !nation && g === state.grid && use2d() ? 'visible' : 'none';
    if (map.getLayoutProperty('grid-' + g, 'visibility') !== v) map.setLayoutProperty('grid-' + g, 'visibility', v);
  }
  for (const b of KEYS) {
    const on = state.bounds.has(b);
    if (on && !nation) loadBound(b);
    for (const l of ['line-', 'hit-']) show(l + b, on && !nation);
    show('sel-' + b, !nation);
  }
  show('labels', !nation);
  for (const l of ['nations', 'nation-sel', 'dots', 'dot-labels']) show(l, nation);
  if (nation && N) {
    $('#nbSet').disabled = past || !METRICS[state.metric].cities;
    map.setPaintProperty('nations', 'fill-color', fillColor(N.list, state.metric, state.nb, state.ng, state.year));
    map.setFilter('nation-sel', ['==', ['get', 'i'], state.nation?.i ?? -1]);
    map.getSource('dots').setData(cityDots(sets, state.nation, state.nb, state.ng, state.year));
  }
  renderPanel();
  map.triggerRepaint();
  legend();
  const u = new URL(location.href);
  u.searchParams.set('grid', state.grid); u.searchParams.set('form', state.form);
  u.searchParams.set('bounds', KEYS.filter(b => state.bounds.has(b)).join(','));
  u.searchParams.delete('mask');
  for (const k of ['view', 'metric', 'year', 'nb', 'ng']) nation ? u.searchParams.set(k, state[k]) : u.searchParams.delete(k);
  if (nation && state.nation) u.searchParams.set('nation', state.nation.a2); else if (N || !nation) u.searchParams.delete('nation');
  history.replaceState(history.state, '', u);
}
const show = (l, on) => map.setLayoutProperty(l, 'visibility', on ? 'visible' : 'none');
async function loadNations() {
  if (loadNations.busy) return;
  loadNations.busy = true;
  try {
    N = parseNations(...await Promise.all(['nations.json', 'history.json'].map(f => json(BASE + f))));
    $('#year').max = N.years.length - 1;
    map.getSource('nations').setData(new URL(BASE + 'countries.geojson', location.href).href);
    const a2 = params.get('nation');
    if (a2) state.nation = N.list.find(c => c.a2 === a2) ?? null;
    apply();
  } catch (e) { console.error(e); $('#total').textContent = '국가 자료를 불러오지 못했습니다. 새로고침해 주세요.'; }
  loadNations.busy = false;
}
function nationLegend() {
  const M = METRICS[state.metric], l = legendHTML(state.metric);
  $('#lname').textContent = M.name; $('#lcell').textContent = `${state.year}년`;
  $('#ramp').style.background = l.ramp; $('#ticks').innerHTML = l.ticks;
  $('#lnote').textContent = `밝을수록 집중된 나라입니다.${M.cities > 1 ? ' 회색은 도시가 둘 미만입니다.' : ''}`;
  $('#total').textContent = '나라를 누르면 세 경계를 비교합니다.';
}
function legend() {
  if (!isCity()) return nationLegend();
  $('#lname').textContent = '인구밀도, 명/km²'; $('#ramp').style.background = css(); $('#ticks').innerHTML = TICKS;
  const col = state.form === '3d' && map.getZoom() < 6.85;
  $('#lcell').textContent = col ? `약 ${cellFor(map.getZoom())}km 셀` : map.getZoom() < 6 ? '주변 평균' : '1km 셀';
  $('#lnote').textContent = col ? '높이는 밀도에 비례하고, 색은 로그 척도입니다.' : '색은 로그 척도입니다.';
  const world = meta.totals, inside = meta.totals_efua.ghs;
  $('#total').textContent = state.grid === 'efua' ? `eFUA 안 ${people(inside)} 명, 세계의 ${(inside / world.ghs * 100).toFixed(0)}%` : `2025년 세계 ${people(world[state.grid])} 명`;
  $('#hint').hidden = map.getZoom() >= 4 || !state.bounds.size;
}

/** 오른쪽 패널: 도시 화면이면 선택한 도시, 국가 화면이면 선택한 국가나 순위 */
function renderPanel() {
  const P = $('#city'), open = isCity() ? !!state.city : !!N && (!!state.nation || state.rank);
  P.hidden = !open;
  document.body.classList.toggle('has-city', open);
  if (!open) return;
  if (isCity()) return renderCity();
  const c = state.nation;
  const kept = P.scrollTop, cmp = state.cmp === undefined ? N.list.find(x => x.a2 === (c?.a2 === 'KR' ? 'JP' : 'KR')) : state.cmp === c ? null : state.cmp;
  P.innerHTML = c ? nationHTML(N, c, state.metric, state.nb, state.ng, state.year, cmp) : rankHTML(N, state.metric, state.nb, state.ng, state.year);
  P.scrollTop = kept;
  if (c) {
    bindChart(P, trend(N, c, cmp, state.metric, state.year), state.metric === 'half' ? null : y => { state.year = y; apply(); });
    const q = P.querySelector('#cmp');
    if (q) q.onchange = () => { state.cmp = N.byI.get(+q.value) ?? null; renderPanel(); };
  }
  P.querySelector('.x').onclick = () => { state.rank = false; pickNation(null); };
  for (const b of P.querySelectorAll('[data-i]')) b.onclick = () => pickNation(N.byI.get(+b.dataset.i), true);
  const t = P.querySelector('#toRank');
  if (t) t.onclick = () => { state.rank = true; pickNation(null); };
}
function pickNation(c, fly) {
  state.nation = c;
  apply();
  const top = c?.b[state.nb][state.ng].top[0] ?? c?.b.uc[state.ng].top[0];
  if (fly && top) {
    const q = sets[c.b[state.nb][state.ng].top[0] ? state.nb : 'uc'][top[0]];
    map.flyTo({ center: [q.lon, q.lat], zoom: Math.min(5.5, Math.max(1.8, 6.6 - Math.log2(Math.sqrt(c.area) / 300))), pitch: 0, duration: calm() ? 0 : 1800 });
  }
}
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
let ucHist = null;
async function cityTrend(c) {
  const u = family(sets, c).uc, box = $('#ucTrend');
  if (!u || !box) return;
  try { ucHist ??= await json(BASE + 'uc_history.json'); } catch (e) { console.error(e); return; }
  if (state.city !== c || !box.isConnected) return;
  const opt = { years: ucHist.years, series: [{ name: '인구', color: '#8fd6c3', vals: ucHist.pop[sets.uc.indexOf(u)].map(v => v * ucHist.unit) }], fmt: people, at: ucHist.years.indexOf(NOW) };
  box.innerHTML = `<h3>도시중심부 인구의 변화 <small>1975~2030년</small></h3>${lineChart(opt)}<p class="note">2025년 경계를 고정하고 센 값이며, 점선은 전망입니다.</p>`;
  bindChart(box, opt);
}
function renderCity() {
  $('#city').innerHTML = cityHTML(sets, state.city, state.grid);
  $('#city .x').onclick = () => select(null);
  cityTrend(state.city);
}
function select(c, fly) {
  state.city = c;
  const f = c && family(sets, c);
  for (const b of KEYS) {
    if (f?.[b]) loadBound(b);
    map.setFilter('sel-' + b, ['==', ['get', 'id'], f?.[b]?.id ?? -1]);
  }
  renderPanel();
  if (!c) return;
  if (fly) {
    const km = Math.sqrt(Math.max(...KEYS.map(b => f[b]?.area ?? 0)));
    map.flyTo({ center: [c.lon, c.lat], zoom: Math.min(9.5, Math.max(6.9, 14.3 - Math.log2(km))), pitch: 0, duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 2200 });
  }
}

map.on('load', () => {
  map.addLayer(columns, 'hit-efua');
  for (const [name, key] of [['grid', 'grid'], ['form', 'form'], ['view', 'view'], ['metric', 'metric'], ['nb', 'nb'], ['ng', 'ng']]) for (const i of document.getElementsByName(name)) {
    i.checked = i.value === state[key];
    i.onchange = () => { state[key] = i.value; apply(); };
  }
  for (const i of document.getElementsByName('bound')) {
    i.checked = state.bounds.has(i.value);
    i.onchange = () => { state.bounds[i.checked ? 'add' : 'delete'](i.value); apply(); };
  }
  map.on('zoom', () => { if (isCity() && (map.getLayoutProperty('grid-' + state.grid, 'visibility') === 'visible') !== use2d()) apply(); else legend(); });
  map.on('click', e => {
    if (!isCity()) {
      const h = map.queryRenderedFeatures(e.point, { layers: ['nations'] })[0];
      return N && pickNation(h ? N.byI.get(h.properties.i) ?? null : null);
    }
    // 겹친 경계에서는 좁은 쪽을 먼저 고른다.
    const at = l => map.queryRenderedFeatures(e.point, { layers: [l] })[0];
    const label = at('labels');
    if (label) return select(byId.efua.get(label.properties.id));
    const hits = KEYS.filter(b => state.bounds.has(b)).map(b => { const h = at('hit-' + b); return h && byId[b].get(h.properties.id); }).filter(Boolean);
    select(hits.sort((a, b) => a.area - b.area)[0] ?? null);
  });
  const place = (tip, p) => { tip.style.transform = `translate(${Math.min(p.x + 14, innerWidth - 170)}px,${Math.min(p.y + 14, innerHeight - 90)}px)`; };
  let timer = null;
  const stop = () => { clearInterval(timer); timer = null; $('#play').textContent = '▶'; $('#play').setAttribute('aria-label', '연도 재생'); };
  const go = i => { state.year = N.years[i]; apply(); };
  $('#year').oninput = e => { stop(); go(+e.target.value); };
  $('#play').onclick = () => {
    if (timer) return stop();
    if (N.years.indexOf(state.year) === N.years.length - 1 || state.year === NOW) go(0);
    $('#play').textContent = '❚❚'; $('#play').setAttribute('aria-label', '일시정지');
    timer = setInterval(() => { const i = N.years.indexOf(state.year) + 1; if (i >= N.years.length || isCity() || state.metric === 'half') return stop(); go(i); if (i === N.years.length - 1) stop(); }, 900);
  };
  let token = 0;
  map.on('mousemove', async e => {
    const my = ++token, tip = $('#tip');
    if (!isCity()) {
      const h = map.queryRenderedFeatures(e.point, { layers: ['nations'] })[0], c = h && N?.byI.get(h.properties.i), M = METRICS[state.metric];
      tip.hidden = !c;
      if (c) { const v = M.get(c, state.nb, state.ng, state.year); tip.innerHTML = `<b>${c.ko}</b><span>${v === null ? '도시가 둘 미만' : M.fmt(v)}</span>`; place(tip, e.point); }
      return;
    }
    if (map.getZoom() < 6 || !use2d()) { tip.hidden = true; return; }
    const [g, w, inside] = await raster.at(e.lngLat.lng, e.lngLat.lat).catch(() => [0, 0, false]);
    if (my !== token) return;
    tip.hidden = !(g || w) || (state.grid === 'efua' && !inside);
    tip.innerHTML = `<b>1km 셀</b><span>GHS-POP ${approx(g)}</span><span>GHS-WUP ${approx(w)}</span>`;
    place(tip, e.point);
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
window.__globe = { map, columns, select, sets, pickNation, nations: () => N };
