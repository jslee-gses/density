import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import './style.css';
import { ColumnLayer } from './columns.js';
import { rasterSource } from './raster.js';
import { css, cellFor } from './scale.js';
import { METRICS, NATIONS, NOW, SERIES, cityDots, fillColor, legendHTML, nationHTML, parseNations, rankHTML, seriesOf, trend } from './nation.js';
import { GROUPS, MEASURES, SEOUL, parseGroups, placesHTML, rankDots, rankListHTML, rankTicks } from './rank.js';
import { bindChart, lineChart } from './chart.js';
import { BOUNDS, cityHTML, family, parse, search, searchIndex, nf, people } from './city.js';

maplibregl.setWorkerUrl(workerUrl);
const $ = s => document.querySelector(s);
const BASE = import.meta.env.BASE_URL + 'data/';
const json = async u => { const r = await fetch(u); if (!r.ok) throw new Error(`${u} ${r.status}`); return r.json(); };
const params = new URLSearchParams(location.search);
const GRIDS = ['ghs', 'wup', 'efua'];
const EXT = Array.from({ length: 16 }, (_, i) => 1975 + i * 5);      // 확장 타일의 연도
const state = {
  // mask=efua는 이전 주소 형식
  grid: params.get('mask') === 'efua' ? 'efua' : GRIDS.includes(params.get('grid')) ? params.get('grid') : 'ghs',
  form: params.get('form') === '2d' ? '2d' : '3d',
  bounds: new Set((params.get('bounds') ?? 'efua').split(',').filter(b => b in BOUNDS)),
  city: null,
  ext: EXT.includes(+params.get('ext')) ? +params.get('ext') : 0, extYear: +params.get('ext') || 1975, ctab: 'den',
  view: ['nation', 'rank'].includes(params.get('view')) ? params.get('view') : 'city',
  group: params.get('group') in GROUPS ? params.get('group') : 'peer', measure: params.get('measure') in MEASURES ? params.get('measure') : 'den', all: false, list: true,
  metric: params.get('metric') in METRICS ? params.get('metric') : 'share',
  nb: params.get('nb') in BOUNDS ? params.get('nb') : 'efua',
  ngroup: params.get('ngroup') in NATIONS ? params.get('ngroup') : 'all',
  ng: params.get('ng') === 'wup' ? 'wup' : 'ghs',
  year: +params.get('year') || NOW, cmp: undefined, nation: null, rank: innerWidth > 760 || params.get('ngroup') in NATIONS,
};

const [meta, world, doc] = await Promise.all([
  json(BASE + 'meta.json'), import('./basemap.json').then(m => m.default), json(BASE + 'cities.json')]);
let G = null;                          // 비교 그룹은 순위 화면을 처음 열 때 받는다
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
      extent: { type: 'raster', tiles: [`density://extent0/{z}/{x}/{y}`], tileSize: 256, maxzoom: 7 },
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
      { id: 'extent', type: 'raster', source: 'extent', layout: { visibility: 'none' }, paint: { 'raster-resampling': 'nearest', 'raster-fade-duration': 0, 'raster-opacity': .72 } },
      { id: 'nations', type: 'fill', source: 'nations', layout: { visibility: 'none' }, paint: { 'fill-color': '#2a333a' } },
      { id: 'borders', type: 'line', source: 'borders', paint: { 'line-color': '#5b6f7c', 'line-width': .7, 'line-opacity': .7 } },
      ...KEYS.map(b => ({ id: 'hit-' + b, type: 'fill', source: 'b-' + b, minzoom: 3, paint: { 'fill-opacity': 0 } })),
      ...KEYS.map(b => ({ id: 'line-' + b, type: 'line', source: 'b-' + b, minzoom: 4, paint: { 'line-color': COLOR[b], ...(b === 'uc' && { 'line-dasharray': [3, 2] }),
        'line-width': ['interpolate', ['linear'], ['zoom'], 4, .5, 8, 1.6], 'line-opacity': ['interpolate', ['linear'], ['zoom'], 4, .4, 7, .95] } })),
      ...KEYS.map(b => ({ id: 'sel-' + b, type: 'line', source: 'b-' + b, filter: ['==', ['get', 'id'], -1], paint: { 'line-color': COLOR[b], 'line-width': 3.2, ...(b === 'uc' && { 'line-dasharray': [3, 1.6] }) } })),
      { id: 'nation-sel', type: 'line', source: 'nations', filter: ['==', ['get', 'i'], -1], layout: { visibility: 'none' }, paint: { 'line-color': '#fff', 'line-width': 2.2 } },
      { id: 'dots', type: 'circle', source: 'dots', layout: { visibility: 'none', 'circle-sort-key': ['case', ['boolean', ['get', 'me'], false], 1, 0] }, paint: { 'circle-color': ['to-color', ['coalesce', ['get', 'color'], '#ff8f3d']], 'circle-opacity': ['case', ['has', 'color'], .92, .75],
        'circle-stroke-color': ['case', ['boolean', ['get', 'me'], false], '#ff8f3d', '#0a1218'], 'circle-stroke-width': ['case', ['boolean', ['get', 'me'], false], 3, 1.5],
        'circle-radius': ['coalesce', ['get', 'r'], ['*', .007, ['sqrt', ['get', 'pop']]]] } },
      { id: 'dot-labels', type: 'symbol', source: 'dots', layout: { visibility: 'none', 'text-field': ['get', 'name'], 'text-font': ['Pretendard Variable', 'sans-serif'], 'text-size': 13, 'symbol-sort-key': ['case', ['boolean', ['get', 'me'], false], -1e10, ['-', 0, ['get', 'pop']]],
        'text-variable-anchor': ['left', 'right', 'top', 'bottom'], 'text-radial-offset': ['case', ['has', 'r'], ['+', .35, ['/', ['to-number', ['get', 'r'], 0], 13]], ['interpolate', ['linear'], ['get', 'pop'], 5e4, .5, 4e6, 1.2, 4e7, 3.4]], 'text-justify': 'auto' },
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
const isCity = () => state.view === 'city', isRank = () => state.view === 'rank';
/** 순위 화면에서도 도시 가까이 가면 점 대신 격자를 보여준다. */
const near = () => map.getZoom() >= 6.5;
const use2d = () => state.form === '2d' || map.getZoom() >= 6.5;

const loaded = new Set();
/** 경계 도형은 처음 쓸 때 받는다. */
function loadBound(b) {
  if (loaded.has(b)) return;
  loaded.add(b);
  map.getSource('b-' + b).setData(new URL(`${BASE}${b}.geojson`, location.href).href);
}

let kept = null, extShown = 0, wasNear = false;
function apply() {
  const nation = state.view === 'nation', rank = isRank(), city = isCity();
  $('#nationCtl').hidden = !nation; $('#cityCtl').hidden = !city; $('#rankCtl').hidden = !rank;
  if (rank && !G) loadGroups();
  if (nation && !N) loadNations();
  if (state.metric === 'half') state.year = NOW;
  if (N) {
    const ys = N.years[seriesOf(state.nb)];
    if (!ys.includes(state.year)) state.year = state.year > ys.at(-1) ? ys.at(-1) : NOW;
  }
  const past = nation && state.year !== NOW;
  // eFUA는 2025년만 있고, 과거·미래는 경계마다 격자가 정해져 있다. 2025년으로 돌아오면 고른 값을 되돌린다.
  if (past) { kept ??= [state.nb, state.ng]; if (state.nb === 'efua') state.nb = 'wup'; state.ng = SERIES[state.nb]; }
  else if (kept) { [state.nb, state.ng] = kept; kept = null; }
  for (const n of ['nb', 'ng', 'metric', 'group', 'measure', 'ngroup']) for (const i of document.getElementsByName(n)) i.checked = i.value === state[n];
  $('#yearSet').disabled = state.metric === 'half' || !N; $('#ngSet').disabled = past;
  $('#yearOut').textContent = state.year;
  if (N) { const ys = N.years[seriesOf(state.nb)]; $('#year').max = ys.length - 1; $('#year').value = ys.indexOf(state.year); }
  document.querySelector('[name=nb][value=efua]').disabled = past;
  $('#yearNote').textContent = state.metric === 'half' ? '이 지표는 2025년만 있습니다.' : !past ? '' : state.nb === 'wup' ? '연도마다 새로 정한 WUP 도시 경계입니다.' : '2025년 도시중심부 경계를 고정한 값입니다.';
  document.body.dataset.view = state.view;
  columns.mode = state.grid === 'wup' ? 1 : 0;
  columns.visible = city && state.form === '3d';
  columns.masked = state.grid === 'efua';
  for (const g of GRIDS) {
    const v = (city && g === state.grid && use2d()) || (rank && g === 'ghs' && near()) ? 'visible' : 'none';
    if (map.getLayoutProperty('grid-' + g, 'visibility') !== v) map.setLayoutProperty('grid-' + g, 'visibility', v);
  }
  for (const b of KEYS) {
    const on = state.bounds.has(b);
    if (on && city) loadBound(b);
    for (const l of ['line-', 'hit-']) show(l + b, on && city);
    show('sel-' + b, !nation);
  }
  show('labels', city || (rank && near()));
  show('extent', city && !!state.ext);
  for (const l of ['nations', 'nation-sel']) show(l, nation);
  for (const l of ['dots', 'dot-labels']) show(l, nation || (rank && !near()));
  if (rank) map.getSource('dots').setData(G ? rankDots(G, seoul, state.group, state.measure) : EMPTY);
  if (nation && N) {
    $('#nbSet').disabled = !METRICS[state.metric].cities;
    map.setPaintProperty('nations', 'fill-color', fillColor(N.list, state.metric, state.nb, state.ng, state.year, state.ngroup));
    map.setFilter('nation-sel', ['==', ['get', 'i'], state.nation?.i ?? -1]);
    map.getSource('dots').setData(cityDots(sets, N, state.nation, state.nb, state.ng, state.year));
  }
  $('#ext').checked = !!state.ext; $('#extSet').hidden = !state.ext;
  $('#extOut').textContent = state.ext ? `${state.ext}년` : '1975~2050년';
  if (state.ext) {
    state.extYear = state.ext; $('#extYear').value = EXT.indexOf(state.ext);
    if (extShown !== state.ext) { extShown = state.ext; map.getSource('extent').setTiles([`density://extent${EXT.indexOf(state.ext)}/{z}/{x}/{y}`]); }
  }
  renderPanel();
  map.triggerRepaint();
  legend();
  const u = new URL(location.href);
  u.searchParams.set('grid', state.grid); u.searchParams.set('form', state.form);
  u.searchParams.set('bounds', KEYS.filter(b => state.bounds.has(b)).join(','));
  state.ext && city ? u.searchParams.set('ext', state.ext) : u.searchParams.delete('ext');
  u.searchParams.delete('mask');
  for (const k of ['view', 'metric', 'year', 'nb', 'ng', 'ngroup']) nation ? u.searchParams.set(k, state[k]) : u.searchParams.delete(k);
  for (const k of ['group', 'measure']) rank ? u.searchParams.set(k, state[k]) : u.searchParams.delete(k);
  if (rank) u.searchParams.set('view', 'rank');
  if (nation && state.nation) u.searchParams.set('nation', state.nation.a2); else if (N || !nation) u.searchParams.delete('nation');
  history.replaceState(history.state, '', u);
}
const show = (l, on) => map.setLayoutProperty(l, 'visibility', on ? 'visible' : 'none');
const seoul = byId.efua.get(SEOUL);
async function loadGroups() {
  if (loadGroups.busy) return;
  loadGroups.busy = true;
  try { G = parseGroups(await json(BASE + 'groups.json'), byId.efua); apply(); }
  catch (e) { console.error(e); $('#total').textContent = '순위 자료를 불러오지 못했습니다. 새로고침해 주세요.'; }
  loadGroups.busy = false;
}
function rankLegend() {
  const M = MEASURES[state.measure];
  $('#total').textContent = '도시를 누르면 자세히 봅니다.'; $('#ramp').style.background = css();
  if (near()) { $('#lname').textContent = '인구밀도, 명/km²'; $('#ticks').innerHTML = TICKS; $('#lcell').textContent = '1km 셀'; $('#lnote').textContent = '색은 로그 척도입니다.'; return; }
  $('#lname').textContent = m2(M); $('#lcell').textContent = '2025년';
  if (G) { const [a, b] = rankTicks(G, state.group, state.measure); $('#ticks').innerHTML = `<span style="left:0%">${a}</span><span style="left:100%">${b}</span>`; }
  $('#lnote').textContent = '원의 크기는 인구, 주황 테두리는 서울입니다.';
}
const m2 = M => M.name + (M.unit === '명' ? '' : `, ${M.unit}`);
async function loadNations() {
  if (loadNations.busy) return;
  loadNations.busy = true;
  try {
    const [doc, wup, uc] = await Promise.all(['nations.json', 'history_wup.json', 'history.json'].map(f => json(BASE + f)));
    N = parseNations(doc, { wup, uc });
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
  $('#lnote').textContent = `밝을수록 집중된 나라입니다.${state.ngroup !== 'all' ? ' 비교 대상만 칠했습니다.' : ''}${M.cities > 1 ? ' 회색은 도시가 둘 미만입니다.' : ''}`;
  $('#total').textContent = '나라를 누르면 세 경계를 비교합니다.';
}
function legend() {
  if (isRank()) return rankLegend();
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
  const P = $('#city'), open = isCity() ? !!state.city : isRank() ? !!state.city || (!!G && state.list) : !!N && (!!state.nation || state.rank);
  P.hidden = !open;
  $('#openList').hidden = !isRank() || open; $('#openRank').hidden = state.view !== 'nation' || open || !N;
  document.body.classList.toggle('has-city', open);
  if (!open) return;
  if (state.city && !(state.view === 'nation')) return renderCity();
  if (isRank()) {
    const y = P.scrollTop;
    P.innerHTML = rankListHTML(G, seoul, state.group, state.measure, state.all); P.scrollTop = y;
    P.querySelector('.x').onclick = () => { state.list = false; renderPanel(); };
    for (const b of P.querySelectorAll('[data-c]')) b.onclick = () => select(byId.efua.get(+b.dataset.c), true);
    bindPlaces(P);
    const t = P.querySelector('#all');
    if (t) t.onclick = () => { state.all = !state.all; renderPanel(); };
    return;
  }
  const c = state.nation;
  const kept = P.scrollTop, cmp = state.cmp === undefined ? N.list.find(x => x.a2 === (c?.a2 === 'KR' ? 'JP' : 'KR')) : state.cmp === c ? null : state.cmp;
  P.innerHTML = c ? nationHTML(N, c, state.metric, state.nb, state.ng, state.year, cmp, state.ngroup) : rankHTML(N, state.metric, state.nb, state.ng, state.year, state.ngroup);
  P.scrollTop = kept;
  if (c) {
    bindChart(P, trend(N, c, cmp, state.metric, state.year, state.nb), state.metric === 'half' ? null : y => { state.year = y; apply(); });
    const q = P.querySelector('#cmp');
    if (q) q.onchange = () => { state.cmp = N.byI.get(+q.value) ?? null; renderPanel(); };
  }
  P.querySelector('.x').onclick = () => { state.rank = false; pickNation(null); };
  for (const b of P.querySelectorAll('[data-i]')) b.onclick = () => pickNation(N.byI.get(+b.dataset.i), true);
  for (const b of P.querySelectorAll('[data-ngroup]')) b.onclick = () => { state.ngroup = b.dataset.ngroup; apply(); };
  const t = P.querySelector('#toRank');
  if (t) t.onclick = () => { state.rank = true; pickNation(null); };
}
const bindPlaces = P => { for (const b of P.querySelectorAll('[data-g]')) b.onclick = () => { state.group = b.dataset.g; apply(); }; };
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
let hist = null;
const TABS = { den: ['총밀도', nf], pop: ['인구', people], area: ['면적', v => `${nf(v)}km²`] };
/** 도시의 추세: 해마다 넓어지는 WUP 경계와 2025년에 고정한 도시중심부 경계 */
async function cityTrend(c) {
  const f = family(sets, c), box = $('#cityTrend');
  if (!box || !(f.wup || f.uc)) return;
  try { hist ??= await Promise.all(['wup_history.json', 'uc_history.json'].map(x => json(BASE + x))); } catch (e) { console.error(e); return; }
  if (state.city !== c || !box.isConnected) return;
  const [W, U] = hist, wi = sets.wup.indexOf(f.wup), ui = sets.uc.indexOf(f.uc), k = state.ctab, years = f.wup ? W.years : U.years;
  const pick = (p, a) => p === null || p === undefined ? null : k === 'pop' ? p : k === 'area' ? a : p / a;
  const series = [];
  if (f.wup) series.push({ name: 'WUP 도시', color: COLOR.wup, vals: years.map((_, i) => pick(W.pop[wi][i] === null ? null : W.pop[wi][i] * W.unit, W.area[wi][i])) });
  if (f.uc && !(k === 'area' && f.wup)) series.push({ name: '고정 경계', color: COLOR.uc, vals: years.map(y => { const i = U.years.indexOf(y); return i < 0 ? null : pick(U.pop[ui][i] * U.unit, f.uc.area); }) });
  const opt = { years, series, fmt: TABS[k][1], at: years.indexOf(state.ext || NOW), last: years.indexOf(2020) };
  const born = f.wup && years.find((_, i) => W.pop[wi][i] !== null);
  box.innerHTML = `<h3>도시의 변화 <small>${years[0]}~${years.at(-1)}년</small></h3>
  <div class="tabs">${Object.entries(TABS).map(([t, [n]]) => `<button data-t="${t}" aria-pressed="${t === k}">${n}</button>`).join('')}</div>${lineChart(opt)}
  <p class="note">${f.wup ? 'WUP 도시는 연도마다 경계를 새로 정한 UN 값입니다.' : ''}${f.uc ? ' 고정 경계는 2025년 도시중심부 경계로 모든 연도를 센 값입니다.' : ''} 점선은 전망입니다.${born > 1975 ? ` 이 도시는 ${born}년부터 WUP 도시로 잡힙니다.` : ''}</p>`;
  bindChart(box, opt, f.wup && isCity() && (y => { state.ext = y; apply(); }));
  for (const b of box.querySelectorAll('[data-t]')) b.onclick = () => { state.ctab = b.dataset.t; cityTrend(c); };
}
function renderCity() {
  const P = $('#city');
  P.innerHTML = cityHTML(sets, state.city, isRank() ? 'ghs' : state.grid);
  P.querySelector('.x').onclick = () => select(null);
  if (isRank() && G) {
    P.querySelector('.sub').insertAdjacentHTML('afterend', `<button class="link" id="toList">순위로 돌아가기</button>${placesHTML(G, state.city, state.group, state.measure)}`);
    P.querySelector('#toList').onclick = () => { state.list = true; select(null); map.easeTo({ zoom: innerWidth < 700 ? 1 : 2.25, pitch: 0, duration: calm() ? 0 : 1400 }); };
    bindPlaces(P);
  }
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
  for (const [name, key] of [['grid', 'grid'], ['form', 'form'], ['view', 'view'], ['group', 'group'], ['measure', 'measure'], ['ngroup', 'ngroup'], ['metric', 'metric'], ['nb', 'nb'], ['ng', 'ng']]) for (const i of document.getElementsByName(name)) {
    i.checked = i.value === state[key];
    i.onchange = () => { state[key] = i.value; if (['view', 'group', 'measure', 'ngroup'].includes(key)) { $('#city').scrollTop = 0; state.list = true; } if (key === 'ngroup') { state.rank = true; state.nation = null; } if (kept && key === 'nb') kept[0] = i.value; apply(); };
  }
  for (const i of document.getElementsByName('bound')) {
    i.checked = state.bounds.has(i.value);
    i.onchange = () => { state.bounds[i.checked ? 'add' : 'delete'](i.value); apply(); };
  }
  map.on('zoom', () => { if (isRank()) return near() !== wasNear ? (wasNear = near(), apply()) : legend(); if (isCity() && (map.getLayoutProperty('grid-' + state.grid, 'visibility') === 'visible') !== use2d()) apply(); else legend(); });
  map.on('click', e => {
    if (isRank()) {
      const h = map.queryRenderedFeatures(e.point, { layers: near() ? ['labels'] : ['dots', 'dot-labels'] })[0];
      return h ? select(byId.efua.get(h.properties.id), !near()) : select(null);
    }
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
  /** 슬라이더와 재생 단추를 묶는다. get/set은 연도 순번을 다룬다. */
  function player(btn, range, { count, get, set, alive, restart, label }) {
    let timer = null;
    const stop = () => { clearInterval(timer); timer = null; $(btn).textContent = '▶'; $(btn).setAttribute('aria-label', label); };
    $(range).oninput = e => { stop(); set(+e.target.value); };
    $(btn).onclick = () => {
      if (timer) return stop();
      if (get() >= count() - 1 || restart()) set(0);
      $(btn).textContent = '❚❚'; $(btn).setAttribute('aria-label', '일시정지');
      timer = setInterval(() => { const i = get() + 1; if (i >= count() || !alive()) return stop(); set(i); if (i === count() - 1) stop(); }, 900);
    };
  }
  const ys = () => N.years[seriesOf(state.nb)];
  player('#play', '#year', { label: '연도 재생', count: () => ys().length, get: () => ys().indexOf(state.year), set: i => { state.year = ys()[i]; apply(); },
    alive: () => !isCity() && state.metric !== 'half', restart: () => state.year === NOW });
  player('#extPlay', '#extYear', { label: '확장 과정 재생', count: () => EXT.length, get: () => EXT.indexOf(state.ext), set: i => { state.ext = EXT[i]; apply(); },
    alive: () => isCity() && !!state.ext, restart: () => false });
  $('#ext').onchange = e => { state.ext = e.target.checked ? state.extYear : 0; if (state.ext && map.getZoom() < 6) state.form = '2d'; for (const i of document.getElementsByName('form')) i.checked = i.value === state.form; apply(); };
  $('#openRank').onclick = () => { state.rank = true; renderPanel(); };
  $('#openList').onclick = () => { state.list = true; renderPanel(); };
  let token = 0;
  map.on('mousemove', async e => {
    const my = ++token, tip = $('#tip');
    if (isRank() && !near()) {
      const p = map.queryRenderedFeatures(e.point, { layers: ['dots'] })[0]?.properties;
      tip.hidden = !p;
      map.getCanvas().style.cursor = p ? 'pointer' : '';
      if (p) { const c = byId.efua.get(p.id), M = MEASURES[state.measure]; tip.innerHTML = `<b></b><span>${m2(M)} ${M.fmt(M.get(c))}</span>`; tip.firstChild.textContent = p.name; place(tip, e.point); }
      return;
    }
    if (!isCity() && !isRank()) {
      const h = map.queryRenderedFeatures(e.point, { layers: ['nations'] })[0], c = h && N?.byI.get(h.properties.i), M = METRICS[state.metric];
      tip.hidden = !c;
      if (c) { const v = M.get(c, state.nb, state.ng, state.year); tip.innerHTML = `<b>${c.ko}</b><span>${v === null ? '도시가 둘 미만' : M.fmt(v)}</span>`; place(tip, e.point); }
      return;
    }
    if (map.getZoom() < 6 || !(use2d() || isRank())) { tip.hidden = true; return; }
    const [g, w, inside] = await raster.at(e.lngLat.lng, e.lngLat.lat).catch(() => [0, 0, false]);
    if (my !== token) return;
    tip.hidden = !(g || w) || (isCity() && state.grid === 'efua' && !inside);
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
window.__globe = { map, columns, select, sets, pickNation, nations: () => N, groups: () => G };
