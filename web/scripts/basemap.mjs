// world-atlas(Natural Earth 1:50m)를 날짜변경선에서 잘라 배경 지도와 국가 도형을 만든다.
// world-atlas는 구면용으로 날짜변경선이 이어져 있어 그대로 쓰면 러시아·남극이 지구를 한 바퀴 감는다.
import { readFileSync, writeFileSync } from 'node:fs';
import { feature, merge, mesh } from 'topojson-client';
import { geoEquirectangular } from 'd3-geo';
import { geoProject } from 'd3-geo-projection';

const world = JSON.parse(readFileSync(new URL('../node_modules/world-atlas/countries-50m.json', import.meta.url)));
const flat = geoEquirectangular().scale(180 / Math.PI).translate([0, 0]).precision(0);
const fix = c => typeof c[0] === 'number' ? [Math.round(c[0] * 1000) / 1000, Math.round(-c[1] * 1000) / 1000] : c.map(fix);
let jumps = 0;
const walk = c => typeof c[0][0] === 'number' ? c.forEach((p, i) => { if (i && Math.abs(p[0] - c[i - 1][0]) > 180 && Math.abs(p[1]) < 89) jumps++; }) : c.forEach(walk);
const cut = g => { const o = geoProject(g, flat), r = { type: o.type, coordinates: fix(o.coordinates) }; walk(r.coordinates); return r; };

const land = feature(world, world.objects.land).features.map(f => cut(f.geometry));
const borders = cut(mesh(world, world.objects.countries, (a, b) => a !== b));

// UN 통계 단위에 맞춰 Natural Earth가 따로 그린 지역을 합친다.
const INTO = { Somaliland: 'Somalia', 'N. Cyprus': 'Cyprus' };
const groups = new Map();
for (const g of world.objects.countries.geometries) {
  const name = INTO[g.properties.name] ?? g.properties.name;
  if (name === 'Antarctica') continue;
  if (!groups.has(name)) groups.set(name, { name, id: null, parts: [] });
  const o = groups.get(name);
  o.parts.push(g);
  if (g.properties.name === name) o.id = g.id ?? null;
}
const countries = [...groups.values()].map((o, i) => ({ type: 'Feature', properties: { i: i + 1, num: o.id, name: o.name }, geometry: cut(merge(world, o.parts)) }));
if (jumps) throw new Error(`날짜변경선을 가로지르는 선분 ${jumps}개가 남았습니다`);
if (countries.length > 254) throw new Error('국가 번호가 8비트를 넘습니다');
writeFileSync(new URL('../src/basemap.json', import.meta.url), JSON.stringify({ land: { type: 'GeometryCollection', geometries: land }, borders }));
writeFileSync(new URL('../public/data/countries.geojson', import.meta.url), JSON.stringify({ type: 'FeatureCollection', features: countries }));
console.log('국가', countries.length, '번호 없음:', countries.filter(c => !c.properties.num).map(c => c.properties.name).join());
