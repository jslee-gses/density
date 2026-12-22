// 국가 집중도: 지표 정의, 순위, 패널
import { BOUNDS, nf, people } from './city.js';
import { css, rampColor } from './scale.js';

const KEYS = Object.keys(BOUNDS);
export const MIN_POP = 1e6;            // 순위에 넣는 최소 국가 인구
const pc = (v, d = 1) => `${(v * 100).toFixed(d)}%`;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const log = (v, a, b) => Math.log(v / a) / Math.log(b / a);

/** get: 값(없으면 null), t: 색 위치 0~1(1이 더 집중), fmt: 표기 */
export const METRICS = {
  share: { name: '1위 도시 인구 비중', note: '전국 인구 가운데 가장 큰 도시에 사는 비율입니다.', cities: 1, fmt: v => pc(v),
    get: (c, b, g) => { const t = c.b[b][g].top; return t.length ? t[0][1] / c.pop[g] : null; },
    t: v => v / .5, ticks: [['0%', 0], ['25%', 50], ['50% 이상', 100]] },
  ratio: { name: '1·2위 도시 배율', note: '가장 큰 도시의 인구를 둘째 도시의 인구로 나눈 값입니다.', cities: 2, fmt: v => `${v.toFixed(1)}배`,
    get: (c, b, g) => { const t = c.b[b][g].top; return t.length > 1 ? t[0][1] / t[1][1] : null; },
    t: v => log(v, 1, 16), ticks: [['1배', 0], ['2', 25], ['4', 50], ['8', 75], ['16배', 100]] },
  hhi: { name: '도시 집중 지수 (HHI)', note: '각 도시가 도시 인구에서 차지하는 비중을 제곱해 더한 값입니다. 1이면 도시가 하나뿐입니다.', cities: 2, fmt: v => v.toFixed(3),
    get: (c, b, g) => { const s = c.b[b][g]; return s.n > 1 ? s.hhi : null; },
    t: v => log(Math.max(v, .005), .005, .64), ticks: [['0.005', 0], ['0.02', 28.6], ['0.08', 57.1], ['0.32', 85.7]] },
  half: { name: '인구 절반이 사는 땅', note: '밀도가 높은 곳부터 채워 인구 절반이 될 때까지 필요한 국토의 비율입니다. 작을수록 집중된 나라이며, 도시 경계와 무관합니다.', cities: 0, low: true,
    fmt: v => pc(v, v < .001 ? 3 : v < .01 ? 2 : 1), get: (c, b, g) => c.half[g] || null,
    t: v => 1 - log(v, .0002, .1), ticks: [['10%', 0], ['1%', 37], ['0.1%', 74.1]] },
};

const region = new Intl.DisplayNames(['ko'], { type: 'region' });
export function parseNations(doc) {
  for (const c of doc.countries) c.ko = c.a2 ? region.of(c.a2) : c.name;
  return { list: doc.countries, names: doc.names, byI: new Map(doc.countries.map(c => [c.i, c])) };
}
/** 집중된 순서. 인구 100만 명 이상이고 값이 있는 국가만 */
export function ranking(list, m, b, g) {
  const M = METRICS[m];
  return list.filter(c => c.pop[g] >= MIN_POP).map(c => ({ c, v: M.get(c, b, g) })).filter(r => r.v !== null)
    .sort((x, y) => M.low ? x.v - y.v : y.v - x.v);
}
/** MapLibre fill-color 식 */
export function fillColor(list, m, b, g) {
  const M = METRICS[m], pairs = [];
  for (const c of list) { const v = M.get(c, b, g); if (v !== null) pairs.push(c.i, `rgb(${rampColor(M.t(v))})`); }
  return ['match', ['get', 'i'], ...pairs, '#2a333a'];
}
export const legendHTML = m => ({ ramp: css(), ticks: METRICS[m].ticks.map(([t, p]) => `<span style="left:${p}%">${t}</span>`).join('') });

const sub = (M, b, g) => `${M.cities ? BOUNDS[b] + ' 경계, ' : ''}2025년 ${g === 'wup' ? 'GHS-WUP' : 'GHS-POP'}`;
export function rankHTML(N, m, b, g) {
  const M = METRICS[m], r = ranking(N.list, m, b, g), kr = r.findIndex(x => x.c.a2 === 'KR');
  const row = (x, i) => `<li><button data-i="${x.c.i}"><b>${i + 1}</b><span>${esc(x.c.ko)}${M.low ? '' : `<i style="width:${x.v / r[0].v * 100}%"></i>`}</span><em>${M.fmt(x.v)}</em></button></li>`;
  return `<button class="x" aria-label="닫기">×</button><h2>${M.name}</h2><p class="sub">${sub(M, b, g)}</p>
  <ol class="rank">${r.slice(0, 10).map(row).join('')}${kr > 9 ? `<li class="gap"></li>${row(r[kr], kr)}` : ''}</ol>
  <p class="note">${M.note} 인구 100만 명 이상${M.cities > 1 ? '이고 도시가 둘 이상인' : '인'} ${r.length}개 국가·지역의 순위입니다.</p>`;
}
export function nationHTML(N, c, m, b, g) {
  const place = (k, x) => { const i = ranking(N.list, k, x, g).findIndex(r => r.c === c); return i < 0 ? '' : `<small>${i + 1}위</small>`; };
  const row = k => `<tr class="${k === m ? 'key' : ''}"><th>${{ share: '1위 도시 비중', ratio: '1·2위 배율', hhi: 'HHI' }[k]}</th>${KEYS.map(x => { const v = METRICS[k].get(c, x, g); return `<td class="${x === b ? 'cur' : ''}">${v === null ? '–' : METRICS[k].fmt(v) + place(k, x)}</td>`; }).join('')}</tr>`;
  const s = c.b[b][g], max = s.top[0]?.[1], first = KEYS.map(x => c.b[x][g].top[0]).map((t, i) => t ? N.names[KEYS[i]][t[0]] || '이름 없는 도시' : '–');
  const h = c.half[g];
  return `<button class="x" aria-label="닫기">×</button><h2>${esc(c.ko)}</h2>
  <p class="sub">인구 ${people(c.pop[g])} · <button class="link" id="toRank">순위 보기</button></p>
  <h3>세 경계로 본 집중도</h3>
  <table><thead><tr><th></th>${KEYS.map(x => `<th class="${x === b ? 'cur' : ''}"><i class="k ${x}"></i>${BOUNDS[x]}</th>`).join('')}</tr></thead><tbody>
  ${row('share')}${row('ratio')}${row('hhi')}
  <tr><th>1위 도시</th>${first.map((t, i) => `<td class="${KEYS[i] === b ? 'cur' : ''}">${esc(t.replace(/ \[.*/, ''))}</td>`).join('')}</tr>
  <tr><th>도시 수</th>${KEYS.map(x => `<td class="${x === b ? 'cur' : ''}">${nf(c.b[x][g].n)}</td>`).join('')}</tr></tbody></table>
  <p class="half">인구 절반이 국토의 <b>${h ? METRICS.half.fmt(h) : '–'}</b>에 삽니다. ${h ? place('half', b).replace(/<\/?small>/g, '').replace(/(\d+위)/, '($1)') : ''}</p>
  <h3>큰 도시 <small>${BOUNDS[b]}</small></h3>
  ${max ? `<ol class="bars">${s.top.slice(0, 6).map(([i, v]) => `<li><span>${esc((N.names[b][i] || '이름 없는 도시').replace(/ \[.*/, ''))}</span><i style="width:${v / max * 100}%"></i><em>${people(v)}</em></li>`).join('')}</ol>` : '<p class="note">이 경계로 잡히는 도시가 없습니다.</p>'}
  <p class="note">국경을 넘는 도시는 이 나라에 속한 부분만 셌습니다. 순위는 인구 100만 명 이상 국가·지역 기준입니다.</p>`;
}
/** 선택한 국가의 도시를 원으로 표시할 점 자료 */
export const cityDots = (sets, c, b, g) => ({ type: 'FeatureCollection', features: c ? c.b[b][g].top.map(([i, v]) => ({
  type: 'Feature', properties: { pop: v, name: (sets[b][i].title).replace(/ \[.*/, '') }, geometry: { type: 'Point', coordinates: [sets[b][i].lon, sets[b][i].lat] } })) : [] });
