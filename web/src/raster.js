import { PMTiles } from 'pmtiles';
import { decode, seqColor } from './scale.js';

// density://{ghs|wup|efua}/{z}/{x}/{y} (efua는 eFUA 안의 GHS-POP) : 회색조 밀도 타일을 받아 브라우저에서 색을 입힌다.
const SEQ = Array.from({ length: 256 }, (_, v) => v === 0 ? null : seqColor(decode(v)));
const VAL = Array.from({ length: 256 }, (_, v) => decode(v));

export function rasterSource(base) {
  const open = f => new PMTiles(new URL(base + f, location.href).href);
  const files = { ghs: open('ghs_2025.pmtiles'), wup: open('wup_2025.pmtiles'), mask: open('efua_mask.pmtiles') };
  const cache = new Map();
  async function gray(key, z, x, y) {
    const r = await files[key].getZxy(z, x, y);
    if (!r) return new Uint8Array(65536);
    const bmp = await createImageBitmap(new Blob([r.data]), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    const c = new OffscreenCanvas(256, 256).getContext('2d', { willReadFrequently: true });
    c.drawImage(bmp, 0, 0);
    const px = c.getImageData(0, 0, 256, 256).data, out = new Uint8Array(65536);
    for (let i = 0; i < 65536; i++) out[i] = px[i * 4];
    return out;
  }
  function values(key, z, x, y) {
    const id = `${key}/${z}/${x}/${y}`;
    if (!cache.has(id)) {
      const p = gray(key, z, x, y);
      p.catch(() => cache.delete(id));
      cache.set(id, p);
      if (cache.size > 400) cache.delete(cache.keys().next().value);
    }
    return cache.get(id);
  }
  async function protocol({ url }) {
    const [key, z, x, y] = url.split('://')[1].split('/'), get = k => values(k, +z, +x, +y);
    const [a, m] = await Promise.all(key === 'efua' ? [get('ghs'), get('mask')] : [get(key)]);
    const img = new ImageData(256, 256), d = img.data;
    for (let i = 0; i < 65536; i++) {
      if (m && !m[i]) continue;
      const col = SEQ[a[i]];
      if (col) { d[i * 4] = col[0]; d[i * 4 + 1] = col[1]; d[i * 4 + 2] = col[2]; d[i * 4 + 3] = 255; }
    }
    return { data: await createImageBitmap(img) };
  }
  /** 좌표의 1km 셀: [GHS 밀도, WUP 밀도, eFUA 안인지] */
  async function at(lng, lat) {
    const n = 128, s = Math.sin(lat * Math.PI / 180);
    const X = ((lng + 540) % 360) / 360 * n, Y = (.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n;
    const x = Math.floor(X), y = Math.floor(Y), i = Math.floor((Y - y) * 256) * 256 + Math.floor((X - x) * 256);
    const [g, w, m] = await Promise.all(['ghs', 'wup', 'mask'].map(k => values(k, 7, x, y)));
    return [VAL[g[i]], VAL[w[i]], m[i] > 0];
  }
  return { protocol, at };
}
