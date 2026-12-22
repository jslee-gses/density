import test from 'node:test';
import assert from 'node:assert/strict';
import { decode, divT, cellFor, DMAX } from '../src/scale.js';
import { search, fold, people } from '../src/city.js';
test('복원 양 끝값', () => { assert.equal(decode(0), 0); assert.equal(decode(1), 1); assert.ok(Math.abs(decode(255) - DMAX) < 1); });
test('차이 색은 같은 값에서 중립', () => assert.equal(divT(1000, 1000), .5));
test('확대 단계별 셀', () => assert.deepEqual([1, 3, 6].map(cellFor), [50, 25, 10]));
test('검색은 악센트를 무시하고 큰 도시 우선', () => {
  const l = [['São Paulo', 21e6], ['Paulínia', 1e5], ['Sao Tome', 1e5]].map(([name, ghs]) => ({ name, ghs, key: fold(name) }));
  assert.equal(search(l, 'sao')[0].name, 'São Paulo'); assert.deepEqual(search(l, ' '), []);
});
test('인구 표기', () => { assert.equal(people(8191988536), '81.92억'); assert.equal(people(25400315), '2,540만'); });
