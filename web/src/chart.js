// 작은 추세선 그래프. 2020년까지는 실선, 이후 전망은 점선.
const W = 336, H = 132, L = 8, R = 74, T = 12, B = 20;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** series: [{name, color, vals}] (값이 없으면 null), last: 마지막 추정 연도의 순번 */
export function lineChart({ years, series, fmt, at, last = years.indexOf(2020) }) {
  const all = series.flatMap(s => s.vals.filter(v => v !== null)), max = Math.max(...all) * 1.08 || 1;
  const x = i => L + i / (years.length - 1) * (W - L - R), y = v => T + (1 - v / max) * (H - T - B);
  const path = (v, a, b) => v.slice(a, b + 1).map((p, i) => p === null ? '' : `${i === 0 || v[a + i - 1] === null ? 'M' : 'L'}${x(a + i).toFixed(1)} ${y(p).toFixed(1)}`).join('');
  const end = series.map(s => ({ s, y: y(s.vals.findLast(v => v !== null) ?? 0) })).sort((a, b) => a.y - b.y);
  end.forEach((e, i) => { if (i && e.y - end[i - 1].y < 15) e.y = end[i - 1].y + 15; });
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(series.map(s => s.name).join(', '))} 추세">
  <line x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}" class="ax"/>
  ${[1975, 2000, 2025, 2050].filter(q => years.includes(q)).map(q => `<text x="${x(years.indexOf(q))}" y="${H - 5}" text-anchor="${q === 1975 ? 'start' : q === 2050 ? 'end' : 'middle'}">${q}</text>`).join('')}
  ${at < 0 ? '' : `<line class="now" x1="${x(at)}" x2="${x(at)}" y1="${T}" y2="${H - B}"/>`}
  ${series.map(s => `<path d="${path(s.vals, 0, last)}" stroke="${s.color}"/><path d="${path(s.vals, last, years.length - 1)}" stroke="${s.color}" stroke-dasharray="4 3"/>${(s.vals[at] ?? null) === null ? '' : `<circle cx="${x(at)}" cy="${y(s.vals[at])}" r="4" fill="${s.color}"/>`}`).join('')}
  ${end.map(e => `<text x="${W - R + 6}" y="${e.y + 4}" class="nm">${esc(e.s.name.length > 6 ? e.s.name.slice(0, 5) + '…' : e.s.name)}</text>`).join('')}
  <rect x="0" y="0" width="${W - R + 6}" height="${H}" fill="transparent" data-hit/></svg>
  <p class="read">${readout(years, series, fmt, at)}</p>`;
}
export const readout = (years, series, fmt, i) => i < 0 ? '' : `<b>${years[i]}년</b> ` + series.map(s => `<span><i style="background:${s.color}"></i>${esc(s.name)} ${s.vals[i] === null ? '–' : fmt(s.vals[i])}</span>`).join(' ');

/** 마우스 위치의 연도 값을 읽어 주고, 누르면 그 연도로 옮긴다. */
export function bindChart(root, opt, onPick) {
  const svg = root.querySelector('svg.chart'), read = root.querySelector('.read');
  if (!svg) return;
  const idx = e => { const r = svg.getBoundingClientRect(), u = (e.clientX - r.left) / r.width * W; return Math.max(0, Math.min(opt.years.length - 1, Math.round((u - L) / (W - L - R) * (opt.years.length - 1)))); };
  svg.onpointermove = e => { read.innerHTML = readout(opt.years, opt.series, opt.fmt, idx(e)); };
  svg.onpointerleave = () => { read.innerHTML = readout(opt.years, opt.series, opt.fmt, opt.at); };
  if (onPick) { svg.style.cursor = 'pointer'; svg.onclick = e => onPick(opt.years[idx(e)]); }
}
