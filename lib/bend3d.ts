// lib/bend3d.ts: draws the bender in real 3D with one WebGL2 shader (ray marching), no libraries.
// Units: the die's centerline radius is 1. x right, y up, z toward the viewer. The bend happens in the z = 0 plane.
export type Vec3 = [number, number, number];
export type Scene = { h: number; angle: number; r: number; heat: Float32Array; pull: number; yaw: number; pitch: number; dark: boolean; arrow: boolean };
export type Engine = { draw: (s: Scene, scale: number) => void; dispose: () => void };

/** Straight length past the bend. */
export const LEG = 1.5;
/** The dies, in tube radii: half their thickness, and how far each groove's lip stops short of the tube's centerline. */
export const DIE_Z = 1.32, LIP = 0.5;
/** Where the groove's lip meets the tube, front to back. */
export const LIP_Z = Math.sqrt(1 - LIP * LIP);
/** How freshly bent the metal is, in steps along the bend: 1 has just been bent, 0 has settled. */
export const HEAT_STEP = 4, HEAT_N = 50;
/** How far the picture reaches past its 640 x 540 box on each side, so shadows can fade out instead of being cut. */
export const BLEED = { left: 0.05, right: 0.2, top: 0.08, bottom: 0.14 };
const TARGET: Vec3 = [-0.5, -0.12, 0], DIST = 7.2, FOCAL = 2.95;

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: Vec3): Vec3 => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };

export function camera(yaw: number, pitch: number) {
  const back: Vec3 = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
  const pos: Vec3 = [TARGET[0] + back[0] * DIST, TARGET[1] + back[1] * DIST, TARGET[2] + back[2] * DIST];
  const f: Vec3 = [-back[0], -back[1], -back[2]], right = norm(cross(f, [0, 1, 0])), up = cross(right, f);
  return { pos, f, right, up };
}
/** Scene point to a 640-wide drawing whose middle is (320, 270). */
export function project(p: Vec3, yaw: number, pitch: number): [number, number] {
  const c = camera(yaw, pitch), v: Vec3 = [p[0] - c.pos[0], p[1] - c.pos[1], p[2] - c.pos[2]], z = dot(v, c.f);
  return [320 + ((dot(v, c.right) * FOCAL) / z) * 320, 270 - ((dot(v, c.up) * FOCAL) / z) * 320];
}
/** The opposite: where a point on the drawing lands on the bend plane. */
export function unproject(x: number, y: number, yaw: number, pitch: number): [number, number] {
  const c = camera(yaw, pitch), a = (x - 320) / 320, b = (270 - y) / 320;
  const d = [0, 1, 2].map((i) => a * c.right[i]! + b * c.up[i]! + FOCAL * c.f[i]!) as Vec3, t = -c.pos[2] / d[2];
  return [c.pos[0] + d[0] * t, c.pos[1] + d[1] * t];
}

const VERT = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`;

const FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes, uMid; uniform float uHalf; uniform vec3 uPos, uF, uRight, uUp, uDie, uPart;
uniform float uH, uA, uR, uPull, uDark, uArrow; uniform float uHeat[${HEAT_N}];
uniform sampler2D uFace;
out vec4 frag;
const float LEG = ${LEG.toFixed(2)}, DZ = ${DIE_Z.toFixed(2)}, LIP = ${LIP.toFixed(2)}, FOCAL = ${FOCAL.toFixed(2)};
const vec3 SUN = normalize(vec3(-.5, .75, 1.));

vec3 outFrame(vec3 p){ // u along the bent leg, s away from the die, z
  float sa = sin(uA), ca = cos(uA); vec2 v = p.xy - vec2(0., 1. - uR) - uR * vec2(sa, ca);
  return vec3(dot(v, vec2(ca, -sa)), dot(v, vec2(sa, ca)), p.z);
}
float box(vec3 p, vec3 b, float r){ vec3 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, max(q.y, q.z)), 0.) - r; }
float smax(float a, float b, float k){ float h = max(k - abs(a - b), 0.) / k; return max(a, b) + h * h * k * .25; }
float cyl(vec2 q, float r, float z, float a, float b){ return max(length(q) - r, max(a - z, z - b)); }

float tube(vec3 p, vec3 o){
  float dIn = max(length(vec2(p.y - 1., p.z)) - uH, max(p.x, -4.2 - p.x));
  vec2 w = p.xy - vec2(0., 1. - uR); float a = atan(w.x, w.y);
  if (a < -(6.2832 - uA) * .5) a += 6.2832;
  a = clamp(a, 0., uA);
  float dArc = length(vec3(w - uR * vec2(sin(a), cos(a)), p.z)) - uH;
  float rho = length(o.yz), dOut = max(rho - uH, max(o.x - LEG, -o.x));
  dOut = max(dOut, -max(rho - uH + .035, LEG - .7 - o.x));
  return min(dIn, min(dArc, dOut));
}
// distance, material: 1 tube, 2 die, 3 tooling, 4 bright bolts, 5 arrow
vec2 near(vec2 a, vec2 b){ return a.x < b.x ? a : b; }
vec2 map(vec3 p){
  vec3 o = outFrame(p);
  vec2 res = vec2(tube(p, o), 1.);
  float rr = length(p.xy), z = p.z;
  // the bend die: a thick disc with a half-round groove turned into its rim, which the tube sits down in
  float die = smax(smax(rr - 1. + uH * LIP, abs(z) - uH * DZ, .03), uH + .006 - length(vec2(rr - 1., z)), .02);
  float sa = sin(uA), ca = cos(uA); vec2 l = vec2(p.x * ca - p.y * sa, p.x * sa + p.y * ca);
  die = max(die, -(length(abs(l) - .27) - .085));
  res = near(res, vec2(die, 2.));
  res = near(res, vec2(cyl(p.xy, .17, z, 0., uH * DZ + .05) , 3.));
  vec2 hx = abs(l); float hex = max(max(hx.x * .866 + hx.y * .5, hx.y) - .1, max(-z, z - uH * DZ - .16));
  res = near(res, vec2(hex, 4.));
  res = near(res, vec2(cyl(p.xy, .3, z, -uH - .6, -uH * DZ), 3.));
  // clamp: a strap round the tube, a block on the die side, a bolt
  float around = length(o.yz) - uH - .004;
  float strap = max(box(o - vec3(.3, .05, 0.), vec3(.12, uH + .1, uH + .07), .03), -around);
  float block = max(box(o - vec3(.3, -uH * (1. + LIP) * .5 - .15, 0.), vec3(.2, uH * (1. - LIP) * .5 + .15, uH * DZ * .9), .02), -around);
  res = near(res, vec2(min(strap, block), 3.));
  res = near(res, vec2(max(length(o.xz - vec2(.3, 0.)) - .055, max(o.y - uH - .28, uH - o.y)), 4.));
  // pressure die, its pin, and the frame arm behind
  float pd = smax(box(p - vec3(-.62, 1. + uH * (LIP + 1.) * .5 + .13, 0.), vec3(.48, uH * (1. - LIP) * .5 + .13, uH * DZ), .03), uH + .006 - length(vec2(p.y - 1., z)), .02);
  vec2 top = vec2(-.62, 1. + uH + .1);
  float k = clamp(dot(p.xy, top) / dot(top, top), 0., 1.), arm = max(length(p.xy - top * k) - .2, abs(z + uH + .17) - .05);
  res = near(res, vec2(min(pd, arm), 3.));
  res = near(res, vec2(cyl(p.xy - top, .075, z, -uH - .2, uH * DZ + .06), 4.));
  if (uArrow > .5) {
    float q = length(vec2(uR, LEG + .24)), a0 = uA + atan(LEG + .24, uR); vec2 w = p.xy - vec2(0., 1. - uR);
    float s0 = sin(a0), c0 = cos(a0); w = vec2(w.x * c0 - w.y * s0, w.x * s0 + w.y * c0);
    float b = clamp(atan(w.x, w.y), -.2, .16);
    float ar = length(vec3(w - q * vec2(sin(b), cos(b)), z)) - .04;
    vec2 t0 = q * vec2(sin(.15), cos(.15)), t1 = q * vec2(sin(.29), cos(.29)); float kk = clamp(dot(w - t0, t1 - t0) / dot(t1 - t0, t1 - t0), 0., 1.);
    ar = min(ar, (length(vec3(w - mix(t0, t1, kk), z)) - mix(.115, .006, kk)) * .8);
    res = near(res, vec2(ar, 5.));
  }
  return res;
}
vec3 normal(vec3 p){
  vec3 n = vec3(0.);
  for (int i = min(int(uRes.x), 0); i < 4; i++) { vec3 e = .5773 * (2. * vec3(((i + 3) >> 1) & 1, (i >> 1) & 1, i & 1) - 1.); n += e * map(p + e * .0012).x; }
  return normalize(n);
}
float shadow(vec3 p, vec3 d){
  float r = 1., t = .03;
  for (int i = min(int(uRes.x), 0); i < 22; i++) { float h = map(p + d * t).x; r = min(r, 9. * h / t); t += clamp(h, .03, .25); if (r < .01 || t > 3.) break; }
  return clamp(r, 0., 1.);
}
float occlusion(vec3 p, vec3 n){
  float o = 0., s = 1.;
  for (int i = min(int(uRes.x), 0); i < 4; i++) { float h = .02 + .07 * float(i); o += (h - map(p + n * h).x) * s; s *= .7; }
  return clamp(1. - 2.2 * o, 0., 1.);
}
// a photo studio: dark room, one big soft light above, two strip lights
vec3 studio(vec3 d){
  float up = d.y * .5 + .5;
  vec3 c = mix(vec3(.05, .07, .085), vec3(.42, .5, .55), smoothstep(.15, .95, up));
  c += vec3(1.7, 1.75, 1.8) * smoothstep(.62, .86, dot(d, normalize(vec3(-.35, .85, .55))));
  c += vec3(.95, 1., 1.05) * (1. - smoothstep(.03, .13, abs(dot(d, normalize(vec3(.8, -.45, .1))) - .28))) * smoothstep(-.2, .3, d.z);
  c += vec3(.9, .72, .3) * .5 * (1. - smoothstep(.02, .16, abs(dot(d, normalize(vec3(-.2, .9, -.3))) + .55)));
  return c;
}
vec3 flatColor(float m){ return m < 1.5 ? vec3(.5, .53, .56) : m < 2.5 ? uDie : m < 3.5 ? uPart : m < 4.5 ? vec3(.6) : vec3(1., .62, .03); }

void main(){
  vec2 uv = (gl_FragCoord.xy - uMid) / uHalf;
  vec3 rd = normalize(uv.x * uRight + uv.y * uUp + FOCAL * uF), ro = uPos;
  float t = 4., m = 0., px = 1. / (uHalf * FOCAL), edge = 1e3, em = 0.;
  for (int i = min(int(uRes.x), 0); i < 90; i++) { vec2 h = map(ro + rd * t); if (h.x < .0006 * t) { m = h.y; break; } if (h.x / t < edge) { edge = h.x / t; em = h.y; } t += h.x * .92; if (t > 11.) break; }
  float wall = -uH - .62;
  if (m < .5) { // nothing hit: only the shadow on the wall behind
    float tw = (wall - ro.z) / rd.z; vec3 p = ro + rd * tw;
    float fade = 1. - smoothstep(1.3, 2.75, length((p.xy - vec2(-.4, -.1)) * vec2(.85, 1.)));
    float s = fade > 0. ? (1. - shadow(p, normalize(vec3(-.4, .6, 1.)))) * fade : 0.;
    vec4 back = vec4(vec3(.01, .05, .07) * s * mix(.27, .5, uDark), s * mix(.27, .5, uDark));
    float cover = clamp(1. - edge / px, 0., 1.); vec3 rim = pow(flatColor(em) * mix(.45, .62, em < 1.5 ? 1. : 0.), vec3(1. / 2.2));
    frag = mix(back, vec4(rim, 1.), cover); return;
  }
  vec3 p = ro + rd * t, n = normal(p), v = -rd, col;
  float ao = occlusion(p, n), sh = shadow(p + n * .004, SUN), dif = max(dot(n, SUN), 0.) * sh, amb = .32 + .3 * n.y + .18 * n.z;
  if (m < 1.5) { // polished steel
    vec3 r = reflect(rd, n), env = studio(r);
    float rt = .05; float rm = 0.;
    for (int i = min(int(uRes.x), 0); i < 24; i++) { vec2 h = map(p + n * .01 + r * rt); if (h.x < .004) { rm = h.y; break; } rt += h.x; if (rt > 2.5) break; }
    if (rm > .5) env = mix(flatColor(rm) * (.35 + .5 * max(r.y, 0.)), env, smoothstep(.15, .8, rt)); // near things only: far ones break up into jagged slivers
    float fres = pow(1. - max(dot(n, v), 0.), 5.);
    vec3 o = outFrame(p); bool bore = o.x > LEG - .69 && length(o.yz) < uH - .02;
    // metal is stretched outside the bend and squeezed inside right where it's being bent, then it settles
    vec2 w = p.xy - vec2(0., 1. - uR); float a = atan(w.x, w.y); if (a < -(6.2832 - uA) * .5) a += 6.2832;
    float s = (length(w) - uR) / uH, inBend = smoothstep(-.05, .1, a) * (1. - smoothstep(uA - .12, uA + .02, a));
    // each bit of tube is named by its place along the finished bend, so its color rides round with it
    float at = clamp((1. - a / max(uA, .001)) * uPull / ${HEAT_STEP.toFixed(1)}, 0., ${(HEAT_N - 1.01).toFixed(2)}); int k = int(at);
    float fresh = mix(uHeat[k], uHeat[k + 1], fract(at));
    vec3 heat = s > 0. ? vec3(.95, .2, .1) : vec3(.1, .34, .95);
    col = env * mix(vec3(.74, .77, .8), vec3(1.), fres) * (.4 + .6 * ao) + dif * .1;
    col = mix(col, heat * (.38 + .45 * dot(env, vec3(.333)) + .35 * dif), min(.95, fresh * inBend * smoothstep(.03, s > 0. ? .8 : .38, abs(s)) * 1.2));
    if (bore) col *= .22;
  } else if (m > 4.5) {
    col = vec3(1., .62, .03) * (.62 + .5 * dif + .2 * n.z);
  } else {
    vec3 base = flatColor(m); float gloss = m > 3.5 ? .5 : .06;
    // grooves are bare metal, rubbed bright by tube
    float groove = m < 2.5 ? length(vec2(length(p.xy) - 1., p.z)) : m < 3.5 && p.x < -.1 && p.x > -1.14 ? length(vec2(p.y - 1., p.z)) : 9.;
    if (groove < uH + .014) { base = mix(base, vec3(.34, .36, .38), .65); gloss = .12; amb = max(amb, .42); }
    if (m < 2.5 && n.z > .9) {
      float sa = sin(uA), ca = cos(uA); vec2 l = vec2(p.x * ca - p.y * sa, p.x * sa + p.y * ca); vec4 f = texture(uFace, l * .5 + .5);
      base = mix(base, f.rgb, f.a);
      gloss *= 1. - f.a;
    }
    float half_ = pow(max(dot(n, normalize(SUN + v)), 0.), 40.) * sh;
    col = base * (amb * ao + 1.25 * dif) + studio(reflect(rd, n)) * gloss * ao * (.35 + .65 * pow(1. - max(dot(n, v), 0.), 3.)) + half_ * .25;
  }
  col = col / (1. + .28 * col);
  frag = vec4(pow(clamp(col, 0., 1.), vec3(1. / 2.2)), 1.);
}`;

/** Degree marks for the die's face. 0 sits at the fixed pointer (9 o'clock) and the die turns clockwise. */
function face(rim: number) {
  const c = document.createElement("canvas"); c.width = c.height = 1024;
  const g = c.getContext("2d")!; g.translate(512, 512); g.fillStyle = g.strokeStyle = "#fff"; g.textAlign = "center"; g.font = "700 50px system-ui, sans-serif";
  const R = rim * 512;
  for (let d = 0; d <= 200; d += 5) {
    g.save(); g.rotate(((-90 - d) * Math.PI) / 180);
    const big = d % 30 === 0; g.lineWidth = big ? 9 : d % 10 ? 3 : 5;
    g.beginPath(); g.moveTo(0, -R + 14); g.lineTo(0, -R + (big ? 54 : d % 10 ? 30 : 40)); g.stroke();
    if (big) g.fillText(String(d), 0, -R + 106);
    g.restore();
  }
  return c;
}

const lin = (hex: string) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2) as Vec3;

/** Compiles in the background where the browser allows it. Rejects when 3D isn't available, or would run in software. */
export async function createBend3D(canvas: HTMLCanvasElement, force = false): Promise<Engine> {
  const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: "high-performance", failIfMajorPerformanceCaveat: !force });
  if (!gl) throw new Error("no webgl2");
  const par = gl.getExtension("KHR_parallel_shader_compile"), prog = gl.createProgram()!;
  const shaders = ([[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const).map(([type, src]) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s); return s; });
  gl.linkProgram(prog);
  if (par) while (!gl.isContextLost() && !gl.getProgramParameter(prog, par.COMPLETION_STATUS_KHR)) await new Promise((r) => setTimeout(r, 40));
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getShaderInfoLog(shaders[1]!) || gl.getProgramInfoLog(prog) || "shader failed");
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(prog, "p"); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const locs = new Map<string, WebGLUniformLocation | null>(), u = (n: string) => { if (!locs.has(n)) locs.set(n, gl.getUniformLocation(prog, n)); return locs.get(n)!; };
  let faceFor = -1;
  return {
    draw(s, scale) {
      if (gl.isContextLost()) return;
      const w = Math.max(1, Math.round(canvas.clientWidth * scale)), h = Math.max(1, Math.round(canvas.clientHeight * scale));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      gl.viewport(0, 0, w, h);
      const bw = w / (1 + BLEED.left + BLEED.right), bh = (bw * 540) / 640;
      gl.uniform1f(u("uHalf"), bw / 2); gl.uniform2f(u("uMid"), bw * (BLEED.left + 0.5), bh * (BLEED.bottom + 0.5));
      if (faceFor !== s.h) { faceFor = s.h; gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, face(1 - s.h * LIP)); gl.generateMipmap(gl.TEXTURE_2D); }
      const c = camera(s.yaw, s.pitch);
      gl.uniform2f(u("uRes"), w, h); gl.uniform3fv(u("uPos"), c.pos); gl.uniform3fv(u("uF"), c.f); gl.uniform3fv(u("uRight"), c.right); gl.uniform3fv(u("uUp"), c.up);
      gl.uniform3fv(u("uDie"), lin(s.dark ? "#2f6679" : "#0c3b4c")); gl.uniform3fv(u("uPart"), lin(s.dark ? "#3a525d" : "#12262f"));
      gl.uniform1f(u("uH"), s.h); gl.uniform1f(u("uA"), (s.angle * Math.PI) / 180); gl.uniform1f(u("uR"), s.r); gl.uniform1f(u("uPull"), s.pull); gl.uniform1fv(u("uHeat"), s.heat); gl.uniform1f(u("uDark"), s.dark ? 1 : 0); gl.uniform1f(u("uArrow"), s.arrow ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() { gl.getExtension("WEBGL_lose_context")?.loseContext(); },
  };
}
