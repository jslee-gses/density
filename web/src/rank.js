// 도시 순위: 비교 그룹 안에서 eFUA의 밀도와 인구 순위를 매긴다.
import { nf, people } from './city.js';
import { rampColor } from './scale.js';
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export const MEASURES = {
  den: { name: '총밀도', get: c => c.pop_ghs / c.area, fmt: nf, unit: '명/km²' },
  pwd: { name: '체감밀도', get: c => c.pwd_ghs, fmt: nf, unit: '명/km²' },
  pop: { name: '인구', get: c => c.pop_ghs, fmt: people, unit: '명' },
};
export const GROUPS = {
  oecd: { name: 'OECD 수도', note: 'OECD 38개 회원국의 수도입니다. 캔버라는 eFUA가 여러 개로 나뉘어 있어 뺐습니다.' },
  gci: { name: 'GCI 포함 도시', note: 'Oxford Economics Global Cities Index 2025의 1,000개 도시 가운데 eFUA와 연결된 곳입니다. 같은 eFUA에 든 도시는 한 번만 셉니다. 룩소르처럼 입력 인구의 위치가 불확실한 곳의 체감밀도는 주의해서 봐야 합니다.' },
  big: { name: 'GCI 300만 명 이상', note: 'GCI 포함 도시 가운데 2015년 인구가 300만 명 이상인 곳으로, 『밀도』 3장의 표본과 같습니다.' },
  peer: { name: '서울과 견줄 도시', note: '2025년 인구가 1,000만 명 이상(UN의 메가시티 인구 기준)이고 세계도시 종합경쟁력지수(GPCI) 2026의 48개 도시에 든 곳입니다. 싱가포르와 홍콩은 인구 기준에 못 미쳐 순위 없이 참고로만 보여줍니다.' },
};
export const SEOUL = 94;

/** groups.json의 번호를 도시로 바꾼다. */
export function parseGroups(doc, byId) {
  const G = { names: doc.names, ref: doc.ref.map(i => byId.get(i)) };
  for (const k in GROUPS) G[k] = doc[k].map(i => byId.get(i));
  return G;
}
export const nameOf = (G, c) => G.names[c.id] ?? c.title;
/** 큰 순서의 [{c, v, r}]. 참고 도시는 r이 null이고 순위를 밀어내지 않는다. */
export function order(G, g, m) {
  const get = MEASURES[m].get;
  let r = 0;
  return [...G[g].map(c => ({ c })), ...(g === 'peer' ? G.ref.map(c => ({ c, ref: true })) : [])]
    .map(x => ({ ...x, v: get(x.c) })).sort((a, b) => b.v - a.v).map(({ ref, ...x }) => ({ ...x, r: ref ? null : ++r }));
}
export function place(G, g, m, c) {
  if (!G[g].includes(c)) return null;
  const get = MEASURES[m].get, v = get(c);
  return G[g].filter(x => get(x) > v).length + 1;
}
/** 한 도시의 그룹별 순위표 */
export function placesHTML(G, c, g, m) {
  const K = Object.keys(MEASURES), rows = Object.keys(GROUPS).filter(k => G[k].includes(c));
  if (!rows.length) return '';
  return `<h3>${esc(nameOf(G, c))}의 순위 <small>높은 순, eFUA 기준</small></h3>
  <table class="places"><thead><tr><th></th>${K.map(k => `<th class="${k === m ? 'cur' : ''}">${MEASURES[k].name}</th>`).join('')}</tr></thead><tbody>
  ${rows.map(k => `<tr class="${k === g ? 'on' : ''}"><th><button data-g="${k}">${GROUPS[k].name}</button> <small>${nf(G[k].length)}</small></th>${K.map(q => `<td class="${q === m ? 'cur' : ''}">${place(G, k, q, c)}위</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}
export function rankListHTML(G, seoul, g, m, all) {
  const M = MEASURES[m], L = order(G, g, m), max = L[0].v, at = L.findIndex(x => x.c === seoul);
  const row = x => `<li><button data-c="${x.c.id}" class="${x.c === seoul ? 'me' : ''}"><b>${x.r ?? '참고'}</b><span>${esc(nameOf(G, x.c))} ${x.c.country === nameOf(G, x.c) ? '' : `<small>${esc(x.c.country)}</small>`}<i style="width:${x.v / max * 100}%"></i></span><em>${M.fmt(x.v)}</em></button></li>`;
  // 긴 목록은 위 10곳, 서울 앞뒤 3곳, 아래 3곳만 먼저 보여준다.
  const keep = i => all || L.length <= 50 || i < 10 || Math.abs(i - at) <= 3 || i >= L.length - 3;
  let html = '', gap = false;
  L.forEach((x, i) => { if (keep(i)) { html += (gap ? '<li class="gap"></li>' : '') + row(x); gap = false; } else gap = true; });
  return `<button class="x" aria-label="닫기">×</button><h2>${GROUPS[g].name}</h2><p class="sub">${nf(G[g].length)}개 도시, ${M.name}${m === 'pop' ? '' : ' ' + M.unit}, 2025년</p>
  ${placesHTML(G, seoul, g, m)}
  <h3>${M.name} 순위</h3><ol class="rank">${html}</ol>
  ${L.length > 50 ? `<button class="link more" id="all">${all ? '줄여 보기' : `${nf(G[g].length)}개 모두 보기`}</button>` : ''}
  <p class="note">${GROUPS[g].note}</p>
  <p class="note">인구는 GHS-POP 2025년, 경계는 2015년 eFUA입니다.</p>`;
}
/** 지도 점. 색은 그룹 안 최소~최대를 로그로 나눈다. */
export function rankDots(G, seoul, g, m) {
  const L = order(G, g, m), a = Math.log(L.at(-1).v), b = Math.log(L[0].v);
  return { type: 'FeatureCollection', features: L.map(({ c, v }) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [c.lon, c.lat] },
    properties: { id: c.id, pop: c.pop_ghs, name: nameOf(G, c), color: `rgb(${rampColor(.12 + .88 * (Math.log(v) - a) / (b - a || 1))})`, r: Math.min(24, Math.max(2.5, Math.sqrt(c.pop_ghs) * (L.length > 100 ? .0026 : .0038))), me: c === seoul } })) };
}
export const rankTicks = (G, g, m) => { const L = order(G, g, m); return [L.at(-1).v, L[0].v].map(MEASURES[m].fmt); };
