// Client-side driver for <MosaicGlobe>: the v9 mosaic sphere as a slowly
// turning globe, drawn by one fragment shader on a single full-canvas quad.
// Two variants share the shader: "globe" (continents, the pointer steers the
// light) and "eyes" (the sphere as a character: two missing stones that follow
// the pointer and blink now and then; no mouth).
// Plain WebGL 1, no library. Every failure path leaves the static SVG sphere
// in place, so the hero is never empty:
//   - prefers-reduced-motion          -> never starts, SVG stays
//   - no WebGL / shader error         -> SVG stays
//   - context lost                    -> loop stops, SVG comes back
// The loop pauses while the globe is off-screen.

const VERTEX = "attribute vec2 p;void main(){gl_Position=vec4(p,0.0,1.0);}";

const FRAGMENT = `
precision highp float;
uniform vec2 uRes; uniform float uTime; uniform vec2 uLight; uniform float uTurn; uniform float uEyes; uniform vec2 uLook; uniform float uMinCell;
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y); }
float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
// the six emerald steps of the brand ramp, light to dark
vec3 ramp(float x){ x = clamp(x, 0.0, 0.999); float i = floor(x * 6.0);
  if (i < 1.0) return vec3(0.655, 0.953, 0.816); if (i < 2.0) return vec3(0.431, 0.906, 0.718);
  if (i < 3.0) return vec3(0.204, 0.827, 0.600); if (i < 4.0) return vec3(0.063, 0.725, 0.506);
  if (i < 5.0) return vec3(0.016, 0.471, 0.341); return vec3(0.024, 0.306, 0.231); }
void main(){
  float R = min(uRes.x, uRes.y) * (0.49 - uEyes * 0.02);
  vec2 C = uRes * 0.5 + vec2(0.0, uEyes * sin(uTime * 1.3) * R * 0.02);
  // 44 stones across, like the design canvas; never smaller than ~7 CSS px
  float cell = max(2.0 * R / 44.0, uMinCell);
  vec2 g = (gl_FragCoord.xy - C) / cell;
  vec2 f = fract(g);
  if (f.x > 0.86 || f.y > 0.86) { gl_FragColor = vec4(0.0); return; }
  vec2 q = (floor(g) + 0.5) * cell / R;
  float d2 = dot(q, q);
  if (d2 > 1.0) { gl_FragColor = vec4(0.0); return; }
  vec3 n = vec3(q, sqrt(1.0 - d2));
  float spin = uTime * (0.22 - uEyes * 0.07) + uTurn;
  float cs = cos(spin), sn = sin(spin);
  vec3 r = vec3(n.x * cs + n.z * sn, n.y, -n.x * sn + n.z * cs);
  float lon = atan(r.z, r.x), lat = asin(r.y);
  vec2 tile = floor(vec2(lon, lat) * 9.0);
  // A few stones left out read as mosaic; in motion they flash as dark holes,
  // so the globe keeps very few and the character none (its eyes are the holes).
  if (hash(tile + 7.0) < 0.005 * (1.0 - uEyes)) { gl_FragColor = vec4(0.0); return; }
  if (uEyes > 0.5) {
    // eyes: stones left out where the eyes are; they look along uLook and
    // close for a moment every ~4 s
    float open = fract(uTime / 4.2) < 0.035 ? 0.18 : 1.0;
    vec2 o = uLook * 0.16;
    vec2 e1 = abs(q - (vec2(-0.27, 0.16) + o)), e2 = abs(q - (vec2(0.27, 0.16) + o));
    vec2 eye = vec2(0.10, 0.15 * open);
    if ((e1.x < eye.x && e1.y < eye.y) || (e2.x < eye.x && e2.y < eye.y)) { gl_FragColor = vec4(0.0); return; }
  }
  float land = (1.0 - uEyes) * (fbm(vec2(lon * 1.7, lat * 2.2) + 3.0) > 0.55 ? -0.12 : 0.14);
  float diff = clamp(dot(n, normalize(vec3(uLight, 0.9))), 0.0, 1.0);
  float v = 1.0 - diff * 0.9 + land + (hash(tile) - 0.5) * 0.22;
  gl_FragColor = vec4(ramp(v), 1.0);
}`;

const REST_LIGHT: [number, number] = [-0.55, 0.65];

function compile(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const s = gl.createShader(type);
  if (!s) return null;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
}

/** Starts one globe; returns its cleanup, or null when it stays an SVG. */
function mount(root: HTMLElement): (() => void) | null {
  const canvas = root.querySelector("canvas");
  if (!canvas) return null;
  const gl = canvas.getContext("webgl", { antialias: false, alpha: true, premultipliedAlpha: false });
  if (!gl) return null;

  const vs = compile(gl, gl.VERTEX_SHADER, VERTEX);
  const fs = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
  const program = gl.createProgram();
  if (!vs || !fs || !program) return null;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(program, "p");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const u = {
    res: gl.getUniformLocation(program, "uRes"),
    time: gl.getUniformLocation(program, "uTime"),
    light: gl.getUniformLocation(program, "uLight"),
    turn: gl.getUniformLocation(program, "uTurn"),
    eyes: gl.getUniformLocation(program, "uEyes"),
    look: gl.getUniformLocation(program, "uLook"),
    minCell: gl.getUniformLocation(program, "uMinCell"),
  };
  const eyes = root.dataset.globe === "eyes";

  // The pointer anywhere over the host (the hero, or the whole page) steers
  // the light and nudges the spin; the eyes look at it.
  const host = root.closest<HTMLElement>("[data-globe-host]") ?? document.documentElement;
  const light = [...REST_LIGHT];
  let lightTarget = [...REST_LIGHT];
  let turn = 0;
  let turnTarget = 0;
  const look = [0, 0];
  let lookTarget = [0, 0];
  let raf = 0;
  let onScreen = true;
  let dead = false;
  const t0 = performance.now();

  let dpr = 1;
  const resize = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(canvas.clientWidth * dpr));
    canvas.height = Math.max(1, Math.round(canvas.clientHeight * dpr));
    gl.viewport(0, 0, canvas.width, canvas.height);
  };

  const draw = () => {
    light[0] += (lightTarget[0] - light[0]) * 0.08;
    light[1] += (lightTarget[1] - light[1]) * 0.08;
    turn += (turnTarget - turn) * 0.05;
    look[0] += (lookTarget[0] - look[0]) * 0.14;
    look[1] += (lookTarget[1] - look[1]) * 0.14;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(u.res, canvas.width, canvas.height);
    gl.uniform1f(u.time, (performance.now() - t0) / 1000);
    gl.uniform2f(u.light, light[0], light[1]);
    gl.uniform1f(u.turn, turn);
    gl.uniform1f(u.eyes, eyes ? 1 : 0);
    gl.uniform2f(u.look, look[0], look[1]);
    gl.uniform1f(u.minCell, 7 * dpr);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  };

  const loop = () => {
    raf = 0;
    if (dead || !onScreen) return;
    draw();
    raf = requestAnimationFrame(loop);
  };
  const start = () => {
    if (!raf && !dead && onScreen) raf = requestAnimationFrame(loop);
  };

  const move = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    const radius = Math.max(1, r.width / 2);
    const dx = (e.clientX - (r.left + radius)) / radius;
    const dy = (r.top + radius - e.clientY) / radius;
    const len = Math.hypot(dx, dy);
    if (eyes) {
      // look straight at the pointer, fully turned once it is 2.5 radii away
      const k = len > 0 ? Math.min(1, len / 2.5) / len : 0;
      lookTarget = [dx * k, dy * k];
      lightTarget = [REST_LIGHT[0] + lookTarget[0] * 0.6, REST_LIGHT[1] + lookTarget[1] * 0.5];
      turnTarget = lookTarget[0] * 0.6;
      return;
    }
    const h = host.getBoundingClientRect();
    const k = len > 1.6 ? 1.6 / len : 1;
    lightTarget = [dx * k, dy * k];
    turnTarget = ((e.clientX - h.left) / Math.max(1, h.width) - 0.5) * 1.2;
  };
  const leave = () => {
    lightTarget = [...REST_LIGHT];
    lookTarget = [0, 0];
    turnTarget = 0;
  };

  // The eyes also follow the keyboard: they look at whichever field has focus.
  const focus = (e: FocusEvent) => {
    if (!eyes || !(e.target instanceof HTMLElement) || !e.target.matches("input, textarea, select, button, a")) return;
    const t = e.target.getBoundingClientRect();
    move({ clientX: t.left + Math.min(t.width, 240) / 2, clientY: t.top + t.height / 2 } as PointerEvent);
  };

  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  const io = new IntersectionObserver((entries) => {
    onScreen = entries.some((e) => e.isIntersecting);
    start();
  });
  io.observe(root);
  host.addEventListener("pointermove", move);
  host.addEventListener("pointerleave", leave);
  document.addEventListener("focusin", focus);

  const lost = (e: Event) => {
    e.preventDefault();
    dead = true;
    root.removeAttribute("data-live");
  };
  canvas.addEventListener("webglcontextlost", lost);

  resize();
  draw();
  root.setAttribute("data-live", "");
  start();

  return () => {
    dead = true;
    cancelAnimationFrame(raf);
    ro.disconnect();
    io.disconnect();
    host.removeEventListener("pointermove", move);
    host.removeEventListener("pointerleave", leave);
    document.removeEventListener("focusin", focus);
    canvas.removeEventListener("webglcontextlost", lost);
  };
}

/** Mounts every globe on the page and returns one cleanup for all of them. */
export function mountGlobes(): () => void {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return () => {};
  const cleanups = [...document.querySelectorAll<HTMLElement>("[data-globe]")]
    .map((root) => {
      try {
        return mount(root);
      } catch {
        return null;
      }
    })
    .filter((c): c is () => void => c !== null);
  return () => cleanups.forEach((c) => c());
}
