// 도시 정보 패널과 검색
export const nf = n => Math.round(n).toLocaleString('ko-KR');
export const people = n => n >= 1e8 ? `${(n / 1e8).toFixed(2)}억` : n >= 1e4 ? `${nf(n / 1e4)}만` : nf(n);
const pct = (a, b) => { const v = (b / a - 1) * 100; return `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}%`; };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const fold = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function search(list, q, n = 7) {
  const k = fold(q.trim());
  if (!k) return [];
  return list.filter(c => c.key.includes(k)).sort((a, b) => (b.key.startsWith(k) - a.key.startsWith(k)) || b.ghs - a.ghs).slice(0, n);
}

export function cityHTML(c) {
  const row = (t, a, b, f = nf) => `<tr><th>${t}</th><td>${f(a)}</td><td>${f(b)}</td><td>${a ? pct(a, b) : '–'}</td></tr>`;
  return `<button class="x" aria-label="닫기">×</button>
  <h2>${esc(c.name)}</h2><p class="sub">${esc(c.country)} · eFUA ${nf(c.area)}km²</p>
  <h3>같은 경계, 두 격자 <small>2025년</small></h3>
  <table><thead><tr><th></th><th>GHS-POP</th><th>GHS-WUP</th><th>차이</th></tr></thead><tbody>
  ${row('인구', c.ghs, c.wup, people)}
  ${row('총밀도', c.ghs / c.area, c.wup / c.area)}
  ${row('체감밀도', c.pwd_ghs, c.pwd_wup)}</tbody></table>
  <h3>같은 도시, 두 경계 <small>2015년</small></h3>
  <table><thead><tr><th></th><th>eFUA</th><th>도시중심부</th></tr></thead><tbody>
  <tr><th>인구</th><td>${people(c.p15)}</td><td>${people(c.ucp)}</td></tr>
  <tr><th>면적 km²</th><td>${nf(c.area)}</td><td>${nf(c.uca)}</td></tr>
  <tr><th>총밀도</th><td>${nf(c.p15 / c.area)}</td><td>${nf(c.ucp / c.uca)}</td></tr></tbody></table>
  <p class="note">밀도 단위는 명/km²입니다. 체감밀도는 1km 셀 밀도를 거주 인구로 가중평균한 값입니다.${c.ucn > 1 ? ` 이 도시권에는 도시중심부 ${c.ucn}개가 있습니다.` : ''}</p>`;
}
