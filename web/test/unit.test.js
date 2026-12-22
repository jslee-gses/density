import test from 'node:test';
import assert from 'node:assert/strict';
import { decode, cellFor, DMAX } from '../src/scale.js';
import { parse, family, searchIndex, search, people } from '../src/city.js';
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
test('인구 표기', () => { assert.equal(people(8191988536), '81.92억'); assert.equal(people(25400315), '2,540만'); });
