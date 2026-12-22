// world-atlas(Natural Earth 1:50m)를 날짜변경선에서 잘라 배경 지도용 GeoJSON으로 만든다.
// world-atlas는 구면용으로 날짜변경선이 이어져 있어 그대로 쓰면 러시아·남극이 지구를 한 바퀴 감는다.
import { readFileSync, writeFileSync } from 'node:fs';
import { feature, mesh } from 'topojson-client';
import { geoEquirectangular } from 'd3-geo';
import { geoProject } from 'd3-geo-projection';

const world = JSON.parse(readFileSync(new URL('../node_modules/world-atlas/countries-50m.json', import.meta.url)));
const flat = geoEquirectangular().scale(180 / Math.PI).translate([0, 0]).precision(0);
const fix = c => typeof c[0] === 'number' ? [Math.round(c[0] * 1000) / 1000, Math.round(-c[1] * 1000) / 1000] : c.map(fix);
const cut = g => { const o = geoProject(g, flat); return { type: o.type, coordinates: fix(o.coordinates) }; };
const land = feature(world, world.objects.land).features.map(f => cut(f.geometry));
const borders = cut(mesh(world, world.objects.countries, (a, b) => a !== b));
writeFileSync(new URL('../src/basemap.json', import.meta.url), JSON.stringify({ land: { type: 'GeometryCollection', geometries: land }, borders }));

let jumps = 0;
const walk = c => typeof c[0][0] === 'number' ? c.forEach((p, i) => { if (i && Math.abs(p[0] - c[i - 1][0]) > 180 && Math.abs(p[1]) < 89) jumps++; }) : c.forEach(walk);
land.forEach(g => walk(g.coordinates)); walk(borders.coordinates);
if (jumps) throw new Error(`날짜변경선을 가로지르는 선분 ${jumps}개가 남았습니다`);
console.log('basemap.json 생성');
