// 도시 자료 읽기, 검색, 비교 패널
export const BOUNDS = { efua: 'eFUA', wup: 'WUP 도시', uc: '도시중심부' };
const KEYS = Object.keys(BOUNDS);
export const nf = n => Math.round(n).toLocaleString('ko-KR');
export const people = n => n >= 1e8 ? `${(n / 1e8).toFixed(2)}억` : n >= 1e4 ? `${nf(n / 1e4)}만` : nf(n);
const pct = (a, b) => { const v = (b / a - 1) * 100; return `${v >= .05 ? '+' : v <= -.05 ? '−' : ''}${Math.abs(v).toFixed(1)}%`; };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/** 표시용 짧은 이름: 'Osaka [Kyoto]' → 'Osaka', 'Tōkyō (Tokyo)' → 'Tokyo' */
const NATIVE = ['Kyiv (Kiev)', 'Helsinki (Helsingfors)', "Aden ('Adan)", 'Halle (Saale)', 'Kempten (Allgäu)', '402 Sul (ACSU-SE 40)'];              // 앞의 이름이 널리 쓰이는 경우
export const shortName = s => NATIVE.includes(s) ? s.replace(/ \(.*/, '') : s.replace(/ \[.*/, '').replace(/^.* \(([^)]+)\)$/, '$1');
export const fold = s => s.normalize('NFD').replace(/[\u0300-\u036f'’‘ʻʼ`]/g, '').toLowerCase();

/** cities.json(열 이름 + 행 배열) -> {efua:[], wup:[], uc:[]}. 각 도시의 b, link(순번), n(포함 수)을 채운다. */
export function parse(doc) {
  const sets = {};
  for (const b of KEYS) {
    const { fields, rows } = doc[b];
    sets[b] = rows.map(r => {
      const o = Object.fromEntries(fields.map((f, i) => [f, r[i]])), c = { b, link: {}, n: {} };
      for (const f of fields) if (KEYS.includes(f)) c.link[f] = o[f]; else if (f.startsWith('n_')) c.n[f.slice(2)] = o[f]; else c[f] = o[f];
      c.country = c.country.replace('Republicofthe', 'Republic of the');
      c.title = b === 'wup' ? shortName(c.name) || '이름 없는 도시' : c.name || '이름 없는 도시';
      return c;
    });
  }
  return sets;
}
/** 같은 도시로 연결된 세 경계 {efua, wup, uc}. 없으면 null */
export const family = (sets, c) => Object.fromEntries(KEYS.map(b => [b, b === c.b ? c : sets[b][c.link[b]] ?? null]));

/** 검색 색인: eFUA를 대표로 두고 그 안 도시중심부의 이름을 별칭으로 붙인다. eFUA 밖 도시중심부는 따로 올린다. */
export function searchIndex(sets) {
  const list = sets.efua.map(c => ({ c, names: [c.name] }));
  for (const u of sets.uc) {
    const names = [...new Set([u.name, ...u.alias.split(';').map(s => s.trim())])].filter(Boolean);
    if (u.link.efua >= 0) list[u.link.efua].names.push(...names); else if (names.length) list.push({ c: u, names });
  }
  const own = new Map(list.filter(e => e.c.b === 'uc').map(e => [e.c, e]));
  for (const w of sets.wup) {             // UN 공식 이름도 별칭으로. 어느 경계와도 겹치지 않는 도시는 따로 올린다.
    if (!w.name) continue;
    const names = [w.title, w.name], e = list[w.link.efua] ?? own.get(sets.uc[w.link.uc]);
    if (e) e.names.push(...names.filter(n => !e.names.includes(n))); else list.push({ c: w, names });
  }
  for (const e of list) e.keys = e.names.map(fold);
  return list;
}
export function search(index, q, n = 7) {
  const k = fold(q.trim());
  if (!k) return [];
  const r = [];
  for (const e of index) {
    let i = e.keys.findIndex(x => x.startsWith(k)), rank = 2;
    if (i < 0) { i = e.keys.findIndex(x => x.includes(k)); rank = 1; }
    if (i >= 0) r.push({ c: e.c, via: i ? e.names[i] : '', rank });
  }
  return r.sort((a, b) => b.rank - a.rank || b.c.pop_ghs - a.c.pop_ghs).slice(0, n);
}

export function cityHTML(sets, c, grid) {
  const f = family(sets, c), g = grid === 'wup' ? 'wup' : 'ghs', gname = g === 'wup' ? 'GHS-WUP' : 'GHS-POP';
  const cells = (fn, fmt = nf) => KEYS.map(b => `<td class="${b === c.b ? 'cur' : ''}">${f[b] ? fmt(fn(f[b])) : '–'}</td>`).join('');
  const pop = x => x['pop_' + g];
  const two = (t, a, b, fmt = nf) => `<tr><th>${t}</th><td>${fmt(a)}</td><td>${fmt(b)}</td><td>${a ? pct(a, b) : '–'}</td></tr>`;
  const notes = [];
  if (f.efua) {
    const w = f.efua.n.wup, u = f.efua.n.uc;
    if (w > 1 || u > 1) notes.push(`이 eFUA 안에는 WUP 도시 ${w}개, 도시중심부 ${u}개가 있고, 표에는 가장 큰 곳만 나옵니다.`);
  } else notes.push('2015년 eFUA에 포함되지 않은 도시입니다.');
  if (f.efua && f.wup && f.wup.area > f.efua.area) notes.push('WUP 도시가 eFUA보다 넓습니다. eFUA는 2015년 경계이고, 매우 큰 도시중심부를 여러 eFUA로 나눈 경우가 있습니다.');
  const other = ['wup', 'uc', 'efua'].filter(b => f[b] && f[b].name && (f[b].title !== c.title || (b === 'wup' && b !== c.b && f[b].name !== f[b].title))).map(b => `${BOUNDS[b]} ${f[b].name}`);
  if (other.length) notes.push(`연결된 경계의 이름: ${other.map(esc).join(', ')}`);
  return `<button class="x" aria-label="닫기">×</button>
  <h2>${esc(c.title)}</h2><p class="sub">${esc([c.b === 'wup' && c.name !== c.title ? c.name : '', c.country, BOUNDS[c.b] + ' 선택'].filter(Boolean).join(' · '))}</p>
  <h3>같은 도시, 세 경계 <small>2025년 ${gname} 인구</small></h3>
  <table><thead><tr><th></th>${KEYS.map(b => `<th class="${b === c.b ? 'cur' : ''}"><i class="k ${b}"></i>${BOUNDS[b]}</th>`).join('')}</tr></thead><tbody>
  <tr class="key"><th>총밀도</th>${cells(x => pop(x) / x.area)}</tr>
  <tr><th>체감밀도</th>${cells(x => x['pwd_' + g])}</tr>
  <tr><th>인구</th>${cells(pop, people)}</tr>
  <tr><th>면적 km²</th>${cells(x => x.area)}</tr></tbody></table>
  <h3>같은 경계, 두 격자 <small>${BOUNDS[c.b]} 기준</small></h3>
  <table><thead><tr><th></th><th>GHS-POP</th><th>GHS-WUP</th><th>차이</th></tr></thead><tbody>
  ${two('총밀도', c.pop_ghs / c.area, c.pop_wup / c.area)}
  ${two('체감밀도', c.pwd_ghs, c.pwd_wup)}
  ${two('인구', c.pop_ghs, c.pop_wup, people)}</tbody></table>
  <div id="cityTrend"></div>
  ${notes.map(n => `<p class="note">${n}</p>`).join('')}
  <p class="note">밀도 단위는 명/km²입니다. 체감밀도는 1km 셀 밀도를 거주 인구로 가중평균한 값입니다.</p>`;
}
