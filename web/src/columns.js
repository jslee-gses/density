import { glsl, cellFor } from './scale.js';

// 인구 격자를 지구본 위 기둥으로 그리는 MapLibre 사용자 정의 레이어(인스턴싱).
const VERT = d => `#version 300 es
${d.vertexShaderPrelude}
${d.define}
in vec3 a_box; in float a_shade;
in vec4 a_cell;
uniform float u_size, u_height, u_fade; uniform int u_mode;
out vec3 v_color; out float v_fade;
${glsl('seq', 'seq')}
${glsl('dvg', 'div')}
void main(){
  float g=a_cell.z/(u_size*u_size), w=a_cell.w/(u_size*u_size);
  float d=u_mode==0?g:u_mode==1?w:max(g,w);
  float lat=radians(a_cell.y), k=u_size*.86/(40030.23*cos(lat));
  vec2 m=vec2(a_cell.x/360.+.5, .5-log(tan(PI/4.+lat/2.))/(2.*PI));
  gl_Position=vec4(2.,2.,2.,1.);
  if(d<1.) return;
#ifdef GLOBE
  if(dot(projectToSphere(m),u_projection_clipping_plane.xyz)+u_projection_clipping_plane.w<0.) return;
#endif
  gl_Position=projectTileFor3D(m+a_box.xy*k, a_box.z*d*u_height);
  v_color=(u_mode==2?dvg(.5+log((w+5.)/(g+5.))/log(1.5)/2.):seq(log(d)/log(50000.)))*a_shade;
  v_fade=u_fade;
}`;
const FRAG = `#version 300 es
precision highp float; in vec3 v_color; in float v_fade; out vec4 o;
void main(){ o=vec4(v_color,1.)*v_fade; }`;

function box() {
  const v = [], q = (a, b, c, d, s) => [a, b, c, a, c, d].forEach(p => v.push(...p, s));
  const p = (x, y, z) => [x * .5, y * .5, z];
  q(p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1), 1);
  q(p(-1, 1, 0), p(1, 1, 0), p(1, 1, 1), p(-1, 1, 1), .74);
  q(p(1, -1, 0), p(-1, -1, 0), p(-1, -1, 1), p(1, -1, 1), .74);
  q(p(1, 1, 0), p(1, -1, 0), p(1, -1, 1), p(1, 1, 1), .55);
  q(p(-1, -1, 0), p(-1, 1, 0), p(-1, 1, 1), p(-1, -1, 1), .55);
  return new Float32Array(v);
}
const angle = (a, b, c, d) => {
  const r = Math.PI / 180;
  return Math.acos(Math.min(1, Math.sin(b * r) * Math.sin(d * r) + Math.cos(b * r) * Math.cos(d * r) * Math.cos((a - c) * r))) / r;
};

export class ColumnLayer {
  id = 'columns'; type = 'custom'; renderingMode = '3d';
  mode = 0; visible = true; masked = false; levels = {}; programs = {};
  constructor(meta, base) { this.meta = meta; this.base = base; }

  onAdd(map, gl) {
    this.map = map; this.gl = gl; this.programs = {};
    this.boxBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.boxBuf);
    gl.bufferData(gl.ARRAY_BUFFER, box(), gl.STATIC_DRAW);
    this.vao = gl.createVertexArray();
    this.load(50);
  }
  key(km) { return km + (this.masked ? 'km_efua' : 'km'); }
  async load(km) {
    const key = this.key(km);
    if (this.levels[key]) return;
    this.levels[key] = { ready: false };
    try {
      const r = await fetch(`${this.base}cells_${key}.bin`);
      if (!r.ok) throw new Error(r.status);
      const data = await r.arrayBuffer(), gl = this.gl, buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      this.levels[key] = { ready: true, buf };
      this.map.triggerRepaint();
    } catch (e) { delete this.levels[key]; this.onerror?.(e); }
  }
  program(gl, sd) {
    if (this.programs[sd.variantName]) return this.programs[sd.variantName];
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, VERT(sd)], [gl.FRAGMENT_SHADER, FRAG]]) {
      const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h);
      if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h));
      gl.attachShader(p, h);
    }
    gl.linkProgram(p);
    const U = n => gl.getUniformLocation(p, n), A = n => gl.getAttribLocation(p, n);
    return this.programs[sd.variantName] = {
      p, box: A('a_box'), shade: A('a_shade'), cell: A('a_cell'),
      u: Object.fromEntries(['u_projection_matrix', 'u_projection_fallback_matrix', 'u_projection_tile_mercator_coords', 'u_projection_clipping_plane',
        'u_projection_tile_origin', 'u_projection_tile_origin_position', 'u_projection_transition', 'u_size', 'u_height', 'u_fade', 'u_mode'].map(n => [n, U(n)])),
    };
  }
  /** 지금 그릴 단계. 아직 받지 못했으면 이미 받은 거친 단계를 쓴다. */
  level(z) {
    const want = cellFor(z);
    this.load(want);
    return [want, 25, 50].find(k => k >= want && this.levels[this.key(k)]?.ready);
  }
  render(gl, args) {
    const z = this.map.getZoom(), fade = Math.min(1, Math.max(0, (7.2 - z) / .7));
    if (!this.visible || fade === 0) return;
    const km = this.level(z);
    this.current = km;
    if (!km) return;
    const P = this.program(gl, args.shaderData), d = args.defaultProjectionData, u = P.u;
    gl.useProgram(P.p);
    gl.uniformMatrix4fv(u.u_projection_matrix, false, d.mainMatrix);
    gl.uniformMatrix4fv(u.u_projection_fallback_matrix, false, d.fallbackMatrix);
    gl.uniform4f(u.u_projection_tile_mercator_coords, ...d.tileMercatorCoords);
    gl.uniform4f(u.u_projection_clipping_plane, ...d.clippingPlane);
    gl.uniform4f(u.u_projection_tile_origin, ...d.tileOrigin);
    gl.uniform2f(u.u_projection_tile_origin_position, ...d.tileOriginPosition);
    gl.uniform1f(u.u_projection_transition, d.projectionTransition);
    gl.uniform1f(u.u_size, km);
    gl.uniform1f(u.u_height, 260 * 2 ** -z);
    gl.uniform1f(u.u_fade, fade);
    gl.uniform1i(u.u_mode, this.mode);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.boxBuf);
    gl.enableVertexAttribArray(P.box); gl.vertexAttribPointer(P.box, 3, gl.FLOAT, false, 16, 0); gl.vertexAttribDivisor(P.box, 0);
    gl.enableVertexAttribArray(P.shade); gl.vertexAttribPointer(P.shade, 1, gl.FLOAT, false, 16, 12); gl.vertexAttribDivisor(P.shade, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.levels[this.key(km)].buf);
    gl.enableVertexAttribArray(P.cell); gl.vertexAttribDivisor(P.cell, 1);
    // 화면에 들어올 수 있는 15° 블록만 그린다.
    const c = this.map.getCenter(), h = this.map.getCanvas().clientHeight, w = this.map.getCanvas().clientWidth;
    const reach = Math.min(92, Math.hypot(w, h) / 2 / (512 * 2 ** z) * 360 * (1 + this.map.getPitch() / 25)) + 12;
    gl.disable(gl.CULL_FACE);
    for (const [bx, by, start, n] of (this.masked ? this.meta.columns_efua : this.meta.columns)[km].blocks) {
      if (angle(c.lng, c.lat, bx, by) > reach) continue;
      gl.vertexAttribPointer(P.cell, 4, gl.FLOAT, false, 16, start * 16);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 30, n);
    }
    gl.bindVertexArray(null);
  }
}
