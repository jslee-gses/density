import { PMTiles } from 'pmtiles';
import { decode, seqColor } from './scale.js';

// density://{ghs|wup|efua}/{z}/{x}/{y} (efua는 eFUA 안의 GHS-POP) : 회색조 밀도 타일을 받아 브라우저에서 색을 입힌다.
const SEQ = Array.from({ length: 256 }, (_, v) => v === 0 ? null : seqColor(decode(v)));
/** [1975년부터 도시, 그 뒤 추가] */
export const EXTENT = [[112, 72, 232], [208, 190, 255]];
const VAL = Array.from({ length: 256 }, (_, v) => decode(v));

export function rasterSource(base) {
  const open = f => new PMTiles(new URL(base + f, location.href).href);
  const files = { ghs: open('ghs_2025.pmtiles'), wup: open('wup_2025.pmtiles'), mask: open('efua_mask.pmtiles'), extent: open('wup_extent.pmtiles') };
  const cache = new Map();
  async function gray(key, z, x, y) {
    const r = await files[key].getZxy(z, x, y);
    const wide = key === 'extent';       // 연도별 16비트: R 아래 8비트, G 위 8비트
    if (!r) return wide ? new Uint16Array(65536) : new Uint8Array(65536);
    const bmp = await createImageBitmap(new Blob([r.data]), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    const c = new OffscreenCanvas(256, 256).getContext('2d', { willReadFrequently: true });
    c.drawImage(bmp, 0, 0);
    const px = c.getImageData(0, 0, 256, 256).data, out = wide ? new Uint16Array(65536) : new Uint8Array(65536);
    for (let i = 0; i < 65536; i++) out[i] = wide ? px[i * 4] | px[i * 4 + 1] << 8 : px[i * 4];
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
  /** n번째 연도의 도시 범위. 1975년에도 도시였던 셀은 진하게, 그 뒤 늘어난 셀은 연하게 */
  function extentImage(bits, n) {
    const img = new ImageData(256, 256), d = img.data;
    for (let i = 0; i < 65536; i++) {
      if (!(bits[i] >> n & 1)) continue;
      const c = bits[i] & 1 ? EXTENT[0] : EXTENT[1];
      d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; d[i * 4 + 3] = 255;
    }
    return createImageBitmap(img);
  }
  async function protocol({ url }) {
    const [key, z, x, y] = url.split('://')[1].split('/'), get = k => values(k, +z, +x, +y);
    if (key.startsWith('extent')) return { data: await extentImage(await get('extent'), +key.slice(6)) };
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
