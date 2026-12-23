import test from 'node:test';
import fs from 'node:fs';
import { METRICS, NATIONS, ranking, parseNations, trend } from '../src/nation.js';
import { order, parseGroups, place } from '../src/rank.js';
import assert from 'node:assert/strict';
import { decode, cellFor, DMAX } from '../src/scale.js';
import { shortName, parse, family, searchIndex, search, people } from '../src/city.js';
test('복원 양 끝값', () => { assert.equal(decode(0), 0); assert.equal(decode(1), 1); assert.ok(Math.abs(decode(255) - DMAX) < 1); });
test('확대 단계별 셀', () => assert.deepEqual([1, 3, 6].map(cellFor), [50, 25, 10]));
const F = ['id', 'name', 'country', 'area', 'pop_ghs', 'pop_wup', 'pwd_ghs', 'pwd_wup', 'lon', 'lat'];
const sets = parse({
  efua: { fields: [...F, 'wup', 'uc', 'n_wup', 'n_uc'], rows: [[7, 'São Paulo', 'Brazil', 10, 21e6, 21e6, 1, 1, 0, 0, 0, 0, 1, 2], [8, 'Seoul', 'Korea', 10, 25e6, 25e6, 1, 1, 0, 0, -1, 2, 0, 1]] },
  wup: { fields: [...F, 'efua', 'uc', 'n_efua', 'n_uc'], rows: [[1, 'São Paulo', '', 5, 1e6, 1e6, 1, 1, 0, 0, 0, 0, 0, 1]] },
  uc: { fields: [...F, 'efua', 'wup', 'n_efua', 'n_wup', 'alias'], rows: [[1, 'São Paulo', '', 5, 1e6, 1e6, 1, 1, 0, 0, 0, 0, 0, 1, 'São Paulo; Osasco'], [2, 'Saomin', '', 5, 1e5, 1e5, 1, 1, 0, 0, -1, -1, 0, 0, ''], [3, 'Seoul', '', 5, 2e7, 2e7, 1, 1, 0, 0, 1, -1, 0, 0, 'Seoul; Incheon']] },
});
test('세 경계 연결', () => {
  const f = family(sets, sets.efua[1]);
  assert.equal(f.efua.id, 8); assert.equal(f.wup, null); assert.equal(f.uc.id, 3);
});
test('검색은 악센트를 무시하고 별칭과 eFUA 밖 도시를 찾는다', () => {
  const x = searchIndex(sets);
  assert.deepEqual(search(x, 'sao').map(r => r.c.name), ['São Paulo', 'Saomin']);
  const [r] = search(x, 'inche'); assert.equal(r.c.name, 'Seoul'); assert.equal(r.via, 'Incheon');
  assert.deepEqual(search(x, ' '), []);
});
const nat = (i, a2, pop, cities, half = .01) => { const s = { n: cities.length, hhi: .2, top: cities.map((v, k) => [k, v]) }, x = { ghs: s, wup: s }; return { i, a2, name: a2, area: 1, pop: { ghs: pop, wup: pop }, half: { ghs: half, wup: half }, b: { efua: x, wup: x, uc: x } }; };
test('국가 순위: 소국과 값 없는 나라는 빠지고, 땅 비율은 작은 순', () => {
  const l = [nat(1, 'KR', 5e7, [2.5e7, 5e6], .02), nat(2, 'JP', 1e8, [3e7, 1.5e7], .01), nat(3, 'SG', 6e6, [6e6]), nat(4, 'LI', 4e4, [2e4, 1e4])];
  assert.deepEqual(ranking(l, 'share', 'efua', 'ghs').map(r => r.c.a2), ['SG', 'KR', 'JP']);
  assert.deepEqual(ranking(l, 'ratio', 'efua', 'ghs').map(r => [r.c.a2, r.v]), [['KR', 5], ['JP', 2]]);
  assert.deepEqual(ranking(l, 'half', 'efua', 'ghs').map(r => r.c.a2).slice(-1), ['KR']);
  assert.equal(parseNations({ countries: [nat(1, 'KR', 1, [])], names: {} }).list[0].ko, '대한민국');
});
test('과거 연도는 시계열을 쓰고, 땅 비율은 2025년만 있다', () => {
  const N = parseNations({ countries: [nat(1, 'KR', 5e7, [2.5e7, 5e6])], names: { uc: {} } }, { uc: { years: [1975, 2025], names: { 0: 'Seoul' }, countries: { 1: { pop: [4e7, 5e7], y: [{ n: 2, hhi: .3, top: [[0, 1e7], [1, 2.5e6]] }, { n: 2, hhi: .3, top: [[0, 2e7]] }] } } } });
  const c = N.list[0];
  assert.equal(METRICS.share.get(c, 'uc', 'ghs', 1975), .25); assert.equal(METRICS.ratio.get(c, 'uc', 'ghs', 1975), 4);
  assert.equal(METRICS.share.get(c, 'efua', 'ghs'), .5); assert.equal(METRICS.half.get(c, 'uc', 'ghs', 1975), null);
  assert.deepEqual(trend(N, c, null, 'half', 2025, 'uc').series[0].vals, [.25, .4]);
  assert.equal(METRICS.share.get(c, 'wup', 'wup', 1975), null);
});
test('짧은 이름', () => assert.deepEqual(['Osaka [Kyoto]', 'Tōkyō (Tokyo)', 'Kyiv (Kiev)', 'Seoul'].map(shortName), ['Osaka', 'Tokyo', 'Kyiv', 'Seoul']));
test('인구 표기', () => { assert.equal(people(8191988536), '81.92억'); assert.equal(people(25400315), '2,540만'); });

test('그룹 순위: 참고 도시는 순위를 밀어내지 않는다', () => {
  const C = [[94, 25, 5], [1, 36, 12], [2, 6, .7], [3, 14, 7]].map(([id, p, a]) => ({ id, pop_ghs: p, area: a, pwd_ghs: p, title: 'c' + id }));
  const byId = new Map(C.map(c => [c.id, c])), doc = { oecd: [94, 1], gci: [94, 1, 3], big: [94, 1], peer: [94, 1, 3], ref: [2], names: { 94: 'Seoul' } };
  const G = parseGroups(doc, byId);
  assert.deepEqual(order(G, 'peer', 'den').map(x => [x.c.id, x.r]), [[2, null], [94, 1], [1, 2], [3, 3]]);
  assert.equal(place(G, 'peer', 'pop', byId.get(94)), 2); assert.equal(place(G, 'peer', 'pop', byId.get(2)), null);
});

test('한국과 견줄 나라는 인구·면적 기준에 맞고, 빠진 고소득국이 없다', () => {
  const L = JSON.parse(fs.readFileSync(new URL('../public/data/nations.json', import.meta.url))).countries, kr = L.find(c => c.a2 === 'KR');
  const ok = c => c.pop.ghs >= kr.pop.ghs / 3 && c.pop.ghs <= kr.pop.ghs * 3 && c.area <= 1e6;
  // 세계은행 FY2027 고소득국 가운데 인구 1,500만 명 이상과 대만
  const rich = 'US JP DE GB FR IT KR ES PL CA SA AU TW CL RO NL RU'.split(' ');
  assert.deepEqual(L.filter(c => rich.includes(c.a2) && ok(c)).map(c => c.a2).sort(), [...NATIONS.peer.set].sort());
  assert.equal(NATIONS.oecd.set.size, 38); assert.equal(L.filter(c => NATIONS.oecd.set.has(c.a2)).length, 38);
  const at = (m, k) => ranking(L, m, 'efua', 'ghs', 2025, k).findIndex(r => r.c.a2 === 'KR') + 1;
  assert.deepEqual(['share', 'ratio', 'hhi', 'half'].map(m => at(m, 'oecd')), [4, 5, 14, 21]);
  assert.deepEqual(['share', 'ratio', 'hhi', 'half'].map(m => at(m, 'peer')), [1, 2, 1, 4]);
});
