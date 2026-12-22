// 국가 집중도: 지표 정의, 순위, 패널
import { BOUNDS, nf, people, shortName } from './city.js';
import { css, rampColor } from './scale.js';
import { lineChart } from './chart.js';

const KEYS = Object.keys(BOUNDS);
export const MIN_POP = 1e6;            // 순위에 넣는 최소 국가 인구
const pc = (v, d = 1) => `${(v * 100).toFixed(d)}%`;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const log = (v, a, b) => Math.log(v / a) / Math.log(b / a);

export const NOW = 2025;
const NONE = { n: 0, hhi: 0, top: [] };
/** 시계열이 있는 경계와 그 격자. eFUA는 2025년만 있다. */
export const SERIES = { wup: 'wup', uc: 'ghs' };
export const seriesOf = b => b === 'uc' ? 'uc' : 'wup';
/** 국가의 도시 체계와 전국 인구. 2025년이 아니면 경계별 시계열(c.h)을 쓴다. */
export function system(c, b, g, y = NOW) {
  if (y === NOW) return { ...c.b[b][g], pop: c.pop[g] };
  const h = c.h?.[b], j = h ? h.years.indexOf(y) : -1;
  return j < 0 ? { ...NONE, pop: null } : { ...h.y[j], pop: h.pop[j] };
}

/** get: 값(없으면 null), t: 색 위치 0~1(1이 더 집중), fmt: 표기 */
export const METRICS = {
  share: { name: '1위 도시 인구 비중', note: '전국 인구 가운데 가장 큰 도시에 사는 비율입니다.', cities: 1, fmt: v => pc(v),
    get: (...a) => { const s = system(...a); return s.top.length ? s.top[0][1] / s.pop : null; },
    t: v => v / .5, ticks: [['0%', 0], ['25%', 50], ['50% 이상', 100]] },
  ratio: { name: '1·2위 도시 배율', note: '가장 큰 도시의 인구를 둘째 도시의 인구로 나눈 값입니다.', cities: 2, fmt: v => `${v.toFixed(1)}배`,
    get: (...a) => { const t = system(...a).top; return t.length > 1 ? t[0][1] / t[1][1] : null; },
    t: v => log(v, 1, 16), ticks: [['1배', 0], ['2', 25], ['4', 50], ['8', 75], ['16배', 100]] },
  hhi: { name: '도시 집중 지수 (HHI)', note: '각 도시가 도시 인구에서 차지하는 비중을 제곱해 더한 값입니다. 1이면 도시가 하나뿐입니다.', cities: 2, fmt: v => v.toFixed(3),
    get: (...a) => { const s = system(...a); return s.n > 1 ? s.hhi : null; },
    t: v => log(Math.max(v, .005), .005, .64), ticks: [['0.005', 0], ['0.02', 28.6], ['0.08', 57.1], ['0.32', 85.7]] },
  half: { name: '인구 절반이 사는 땅', note: '밀도가 높은 곳부터 채워 인구 절반이 될 때까지 필요한 국토의 비율입니다. 작을수록 집중된 나라이며, 도시 경계와 무관합니다.', cities: 0, low: true,
    fmt: v => pc(v, v < .001 ? 3 : v < .01 ? 2 : 1), get: (c, b, g, y = NOW) => y === NOW ? c.half[g] || null : null,
    t: v => 1 - log(v, .0002, .1), ticks: [['10%', 0], ['1%', 37], ['0.1%', 74.1]] },
};

const region = new Intl.DisplayNames(['ko'], { type: 'region' });
/** hist: {wup: history_wup.json, uc: history.json} */
export function parseNations(doc, hist = {}) {
  for (const c of doc.countries) {
    c.ko = c.a2 ? region.of(c.a2) : c.name;
    c.h = {};
    for (const b in hist) { const h = hist[b].countries[c.i]; if (h) c.h[b] = { ...h, years: hist[b].years }; }
  }
  for (const b in hist) Object.assign(doc.names[b] ??= {}, hist[b].names);
  return { list: doc.countries, names: doc.names, extra: hist.wup?.extra ?? {}, years: Object.fromEntries(Object.entries(hist).map(([b, h]) => [b, h.years])), byI: new Map(doc.countries.map(c => [c.i, c])) };
}
/** 집중된 순서. 인구 100만 명 이상이고 값이 있는 국가만 */
export function ranking(list, m, b, g, y = NOW) {
  const M = METRICS[m];
  return list.filter(c => c.pop[g] >= MIN_POP).map(c => ({ c, v: M.get(c, b, g, y) })).filter(r => r.v !== null)
    .sort((x, y) => M.low ? x.v - y.v : y.v - x.v);
}
/** MapLibre fill-color 식 */
export function fillColor(list, m, b, g, y) {
  const M = METRICS[m], pairs = [];
  for (const c of list) { const v = M.get(c, b, g, y); if (v !== null) pairs.push(c.i, `rgb(${rampColor(M.t(v))})`); }
  return ['match', ['get', 'i'], ...pairs, '#2a333a'];
}
export const legendHTML = m => ({ ramp: css(), ticks: METRICS[m].ticks.map(([t, p]) => `<span style="left:${p}%">${t}</span>`).join('') });

const sub = (M, b, g, y) => `${M.cities ? BOUNDS[b] + ' 경계, ' : ''}${y}년 ${g === 'wup' ? 'GHS-WUP' : 'GHS-POP'}`;
export function rankHTML(N, m, b, g, y) {
  const M = METRICS[m], r = ranking(N.list, m, b, g, y), kr = r.findIndex(x => x.c.a2 === 'KR');
  const row = (x, i) => `<li><button data-i="${x.c.i}"><b>${i + 1}</b><span>${esc(x.c.ko)}${M.low ? '' : `<i style="width:${x.v / r[0].v * 100}%"></i>`}</span><em>${M.fmt(x.v)}</em></button></li>`;
  return `<button class="x" aria-label="닫기">×</button><h2>${M.name}</h2><p class="sub">${sub(M, b, g, y)}</p>
  <ol class="rank">${r.slice(0, 10).map(row).join('')}${kr > 9 ? `<li class="gap"></li>${row(r[kr], kr)}` : ''}</ol>
  <p class="note">${M.note} 2025년 인구 100만 명 이상${M.cities > 1 ? '이고 도시가 둘 이상인' : '인'} ${r.length}개 국가·지역의 순위입니다.</p>`;
}
const COLORS = ['#8fd6c3', '#ff8f3d'];
/** 선택한 국가와 비교 국가의 추세. eFUA를 고르면 WUP 도시로 그린다. */
export function trend(N, c, cmp, m, y, b) {
  const s = seriesOf(b), years = N.years[s];
  const k = m === 'half' ? 'share' : m, M = METRICS[k];
  const series = [c, cmp].filter(x => x?.h[s]).map((x, i) => ({ name: x.ko, color: COLORS[i], vals: years.map(q => { const h = x.h[s], j = h.years.indexOf(q); return M.get({ b: { [s]: { h: h.y[j] } }, pop: { h: h.pop[j] } }, s, 'h'); }) }));
  return { k, years, series, fmt: M.fmt, at: years.indexOf(y), last: years.indexOf(2020) };
}
const short = { share: '1위 도시 비중', ratio: '1·2위 배율', hhi: 'HHI' };
export function nationHTML(N, c, m, b, g, y, cmp) {
  const cols = y === NOW ? KEYS : [b], s = system(c, b, g, y), max = s.top[0]?.[1], h = c.half[g];
  const cur = x => cols.length > 1 && x === b ? 'cur' : '';
  const place = (k, x) => { const i = ranking(N.list, k, x, g, y).findIndex(r => r.c === c); return i < 0 ? '' : `${i + 1}위`; };
  const cell = (k, x) => { const v = METRICS[k].get(c, x, g, y); return v === null ? '–' : `${METRICS[k].fmt(v)}<small>${place(k, x)}</small>`; };
  const row = k => `<tr class="${k === m ? 'key' : ''}"><th>${short[k]}</th>${cols.map(x => `<td class="${cur(x)}">${cell(k, x)}</td>`).join('')}</tr>`;
  const name = (x, i) => esc(shortName(N.names[x][i] || '이름 없는 도시'));
  const first = x => { const t = system(c, x, g, y).top[0]; return t ? name(x, t[0]) : '–'; };
  const T = trend(N, c, cmp, m, y, b);
  const opts = N.list.filter(x => x.h[seriesOf(b)] && x !== c && x.pop.ghs >= MIN_POP).sort((p, q) => p.ko.localeCompare(q.ko, 'ko'));
  return `<button class="x" aria-label="닫기">×</button><h2>${esc(c.ko)}</h2>
  <p class="sub">${y}년 인구 ${s.pop ? people(s.pop) : '–'} · <button class="link" id="toRank">순위 보기</button></p>
  ${T.series.length ? `<h3>${short[T.k]}의 변화 <small>${BOUNDS[seriesOf(b)]}</small></h3>
  <div id="trend">${lineChart(T)}</div>
  <label class="cmp">비교 <select id="cmp"><option value="">없음</option>${opts.map(x => `<option value="${x.i}"${x === cmp ? ' selected' : ''}>${esc(x.ko)}</option>`).join('')}</select></label>` : ''}
  <h3>${y === NOW ? '세 경계로 본 집중도' : '집중도'} <small>${y}년</small></h3>
  <table><thead><tr><th></th>${cols.map(x => `<th class="${cur(x)}"><i class="k ${x}"></i>${BOUNDS[x]}</th>`).join('')}</tr></thead><tbody>
  ${row('share')}${row('ratio')}${row('hhi')}
  <tr><th>1위 도시</th>${cols.map(x => `<td class="${cur(x)}">${first(x)}</td>`).join('')}</tr>
  <tr><th>도시 수</th>${cols.map(x => `<td class="${cur(x)}">${nf(system(c, x, g, y).n)}</td>`).join('')}</tr></tbody></table>
  ${y === NOW ? `<p class="half">인구 절반이 국토의 <b>${h ? METRICS.half.fmt(h) : '–'}</b>에 삽니다. ${h && place('half', b) ? `(${place('half', b)})` : ''}</p>` : ''}
  <h3>큰 도시 <small>${BOUNDS[b]}, ${y}년</small></h3>
  ${max ? `<ol class="bars">${s.top.slice(0, 6).map(([i, v]) => `<li><span>${name(b, i)}</span><i style="width:${v / max * 100}%"></i><em>${people(v)}</em></li>`).join('')}</ol>` : '<p class="note">이 경계로 잡히는 도시가 없습니다.</p>'}
  <p class="note">국경을 넘는 도시는 이 나라에 속한 부분만 셌습니다. 순위는 2025년 인구 100만 명 이상 국가·지역 기준입니다.${T.series.length ? ` ${b === 'uc' ? '추세는 2025년 도시중심부 경계를 고정하고 계산했습니다.' : '추세는 연도마다 새로 정한 WUP 도시 경계로 계산했습니다.'} 점선은 전망입니다.` : ''}</p>`;
}
/** 선택한 국가의 도시를 원으로 표시할 점 자료 */
export const cityDots = (sets, N, c, b, g, y) => ({ type: 'FeatureCollection', features: c ? system(c, b, g, y).top.map(([i, v]) => {
  const q = sets[b][i] ?? { title: N.extra[i][0], lon: N.extra[i][1], lat: N.extra[i][2] };   // 2025년에 없는 도시
  return { type: 'Feature', properties: { pop: v, name: shortName(q.title) }, geometry: { type: 'Point', coordinates: [q.lon, q.lat] } };
}) : [] });
