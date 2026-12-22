// 색과 부호화 규칙. 파이프라인 tiles.py의 encode와 같은 식을 쓴다.
export const DMAX = 400000;
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const SEQ = ['#12303a', '#165260', '#1e7d86', '#43aaa3', '#8fd6c3', '#ecfff5'].map(hex);
const DIV = ['#4c9bff', '#3f6ea8', '#53585f', '#a8703f', '#ff9a45'].map(hex);

function ramp(stops, t) {
  const x = Math.min(Math.max(t, 0), 1) * (stops.length - 1), i = Math.min(Math.floor(x), stops.length - 2);
  return stops[i].map((c, k) => Math.round(c + (stops[i + 1][k] - c) * (x - i)));
}
export const decode = v => v === 0 ? 0 : Math.exp((v - 1) / 254 * Math.log(DMAX));
/** 밀도 1~50,000명/km²를 로그로 0~1에 대응 */
export const seqT = d => Math.log(Math.max(d, 1)) / Math.log(50000);
export const seqColor = d => ramp(SEQ, seqT(d));
/** WUP/GHS 비율의 로그: ±50%(1.5배)에서 양 끝 */
export const divT = (g, w) => 0.5 + Math.log((w + 5) / (g + 5)) / Math.log(1.5) / 2;
export const divColor = (g, w) => ramp(DIV, divT(g, w));
export const css = (kind, n = 12) => `linear-gradient(90deg,${Array.from({ length: n + 1 }, (_, i) => `rgb(${ramp(kind === 'div' ? DIV : SEQ, i / n)})`).join()})`;
export const glsl = (name, kind) => {
  const s = kind === 'div' ? DIV : SEQ;
  return `vec3 ${name}(float t){float x=clamp(t,0.,1.)*${s.length - 1}.;vec3 c[${s.length}]=vec3[](${s.map(c => `vec3(${c.map(v => (v / 255).toFixed(4))})`)});int i=min(int(x),${s.length - 2});return mix(c[i],c[i+1],x-float(i));}`;
};
/** 확대 수준에 따른 기둥 셀 크기(km) */
export const cellFor = z => z < 2.6 ? 50 : z < 4.4 ? 25 : 10;
