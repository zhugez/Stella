import { depthBundle, unpackDepth } from "../atlas/depth";
import { isSoftware, program } from "../galaxy/engine";

/** Where the depth map of an atlas picture lives; null for any other picture. */
export const depthOf = (src: string | null) => (src && /\/atlas\/(img|thumb)\//.test(src) ? src.replace(/\/atlas\/(img|thumb)\//, "/atlas/depth/") : null);

const inFlight = new Map<string, Promise<ReturnType<typeof unpackDepth> | null>>();

/** The depth map at `src` (see depthOf), taken out of its bundle; null if there is none. */
export async function loadDepth(src: string) {
  const { url, file } = depthBundle(src);
  let load = inFlight.get(url);
  if (!load) {
    load = fetch(url, { priority: "low" })
      .then(async (response) => (response.ok ? unpackDepth(new Uint8Array(await response.arrayBuffer())) : null))
      .finally(() => inFlight.delete(url));
    inFlight.set(url, load);
  }
  const data = (await load.catch(() => null))?.get(file);
  if (!data) return null;
  const img = new Image();
  img.src = URL.createObjectURL(new Blob([data], { type: "image/webp" }));
  return img.decode().then(() => img, () => null).finally(() => URL.revokeObjectURL(img.src));
}

const HEAD = "#version 300 es\nprecision highp float; in vec2 q; ";
const VS = "#version 300 es\nconst vec2 P[4] = vec2[4](vec2(0, 0), vec2(1, 0), vec2(0, 1), vec2(1, 1)); out vec2 q; void main(){ q = P[gl_VertexID]; gl_Position = vec4(q * 2.0 - 1.0, 0, 1); }";

/* A picture is prepared once, in three steps, then drawn from any angle. */

/** 1. The small depth map redrawn at full size, its edges snapped to the edges of the paint. */
const EDGE_FS = `${HEAD}out vec4 o; uniform sampler2D uImg, uDepth;
void main(){
  vec3 c = textureLod(uImg, q, 0.5).rgb; float s = 0.0, w = 0.0, lo = 1.0, hi = 0.0;
  for (int y = -3; y <= 3; y++) for (int x = -3; x <= 3; x++) {
    vec2 p = q + vec2(x, y) / 256.0; float d = textureLod(uDepth, p, 0.0).r; vec3 e = textureLod(uImg, p, 0.5).rgb - c;
    float k = exp(-dot(e, e) * 60.0 - float(x * x + y * y) * 0.14); s += d * k; w += k; lo = min(lo, d); hi = max(hi, d);
  }
  s /= w; if (hi - lo > 0.08) s = mix(s, mix(lo, hi, smoothstep(0.12, 0.38, (s - lo) / (hi - lo))), smoothstep(0.08, 0.14, hi - lo));
  o = vec4(s);
}`;
/** 2. Keep only paint that nothing nearby stands in front of. */
const CLEAR_FS = `${HEAD}layout(location=0) out vec4 o; layout(location=1) out vec4 od; uniform sampler2D uImg, uDepth;
float H(vec2 p){ return textureLod(uDepth, clamp(p, 0.0, 1.0), 0.0).r; }
void main(){
  float d = H(q), lo = d, hi = d;
  for (int i = 0; i < 16; i++) { float a = float(i) * 0.3927; vec2 r = vec2(cos(a), sin(a));
    lo = min(lo, min(H(q + r * 0.055), min(H(q + r * 0.03), H(q + r * 0.012)))); hi = max(hi, max(H(q + r * 0.006), H(q + r * 0.013))); }
  float w = (1.0 - smoothstep(0.07, 0.13, d - lo)) * (1.0 - smoothstep(0.03, 0.07, hi - d));
  o = vec4(texture(uImg, q).rgb * w, w); od = vec4(d * w, 0.0, 0.0, w);
}`;
/** 3. Fill the gaps from their surroundings: this is the scenery behind everything. */
const FILL_FS = `${HEAD}out vec4 o; uniform sampler2D uImg, uDepth;
void main(){
  vec4 e = textureLod(uImg, q, 9.0), c = vec4(e.rgb / max(e.a, 0.004), textureLod(uDepth, q, 9.0).r / max(e.a, 0.004));
  for (int l = 8; l >= 0; l--) { vec4 t = textureLod(uImg, q, float(l)), d = textureLod(uDepth, q, float(l));
    c = mix(c, vec4(t.rgb / max(t.a, 0.004), d.r / max(d.a, 0.004)), smoothstep(l == 0 ? 0.3 : 0.02, l == 0 ? 0.95 : 0.3, t.a)); }
  o = c;
}`;
/** Marches a ray into the picture (white depth is near) from the angle uView. */
const FS = `${HEAD}out vec4 o;
uniform sampler2D uImg, uDepth, uBack; uniform vec2 uView; uniform float uLod;
const float DEEP = 0.3, FRAME = 0.42; // depth of the relief, and where the picture's frame sits in it
float H(vec2 p){ return textureLod(uDepth, p, 0.0).r; }
float soft(vec2 p){ return textureLod(uDepth, p, 3.5).r; }
void main(){
  vec2 uv = (vec2(q.x, 1.0 - q.y) - 0.5) * 0.93 + 0.5, dir = uView * DEEP, back = dir / max(length(dir), 1e-4), p;
  const int S = 48; float z = 1.0, b = 1.0;
  for (int i = 0; i <= S; i++) { z = 1.0 - float(i) / float(S); p = uv + dir * (z - FRAME); if (H(p) >= z) break; b = z; }
  float a = z; for (int i = 0; i < 6; i++) { float m = (a + b) * 0.5; if (H(uv + dir * (m - FRAME)) >= m) a = m; else b = m; }
  z = a; p = uv + dir * (z - FRAME);
  vec3 t = textureLod(uImg, p, uLod).rgb;
  // The ray slipped in behind an edge: what shows there is the scenery, not the side of the thing.
  float gap = length(dir) < 1e-3 ? 0.0 : smoothstep(0.04, 0.08, max(H(p - back * 0.005) - z, z - H(p + back * 0.004)));
  if (gap > 0.0) {
    // The scenery is smooth, so a few corrections land on it without steps.
    float y = z; vec2 r = p;
    for (int i = 0; i < 8; i++) { r = uv + dir * (y - FRAME); y = mix(y, min(z, textureLod(uBack, r, 1.0).a), 0.7); }
    t = mix(t, textureLod(uBack, r, uLod).rgb, gap); z = mix(z, max(y, 0.0), gap); p = mix(p, r, gap);
  }
  t = pow(t, vec3(2.2));
  // Revealed scenery lies under the thing in the depth map, so it must not count as fully in its shadow.
  vec2 L = vec2(-0.5, -0.75) * DEEP; float sh = 0.0;
  for (int i = 1; i <= 12; i++) { float k = float(i) / 12.0 * 0.45; sh = max(sh, smoothstep(0.03, 0.2, textureLod(uDepth, p + L * k, 1.5).r - z - k) * (1.0 - k * 1.8)); }
  float px = 5.0 / 256.0;
  vec2 g = vec2(soft(p + vec2(px, 0)) - soft(p - vec2(px, 0)), soft(p + vec2(0, px)) - soft(p - vec2(0, px))) / (2.0 * px) * DEEP;
  float lit = 0.62 + 0.5 * max(dot(normalize(vec3(-clamp(g, -0.7, 0.7), 1.0)), normalize(vec3(-0.45, -0.65, 1.1))), 0.0);
  o = vec4(pow(t * lit * (1.0 - (0.42 - 0.34 * gap) * sh), vec3(1.0 / 2.2)), 1.0);
}`;

const SIDE = 512;
/** Every picture is drawn in a corner of one canvas of this size: giving a canvas another size waits for all the GPU has to do. */
const SHEET = 1300;
type Pass = "edge" | "clear" | "fill" | "draw";
type Kit = { gl: WebGL2RenderingContext; cv: HTMLCanvasElement; prog: Record<Pass, WebGLProgram>; view: WebGLUniformLocation | null; lod: WebGLUniformLocation | null };
type Ready = { img: WebGLTexture; depth: WebGLTexture; back: WebGLTexture };
let kit: Kit | null | undefined;
// Prepared pictures, newest last. One is prepared again if it comes back after eviction.
const cache = new Map<HTMLImageElement, Ready>();

/** One small context draws every picture; null when this device cannot. */
function studio(): Kit | null {
  if (kit !== undefined) return kit;
  kit = null;
  try {
    const cv = document.createElement("canvas");
    cv.width = cv.height = SHEET;
    const gl = cv.getContext("webgl2", { alpha: false, antialias: false, failIfMajorPerformanceCaveat: true });
    if (!gl || isSoftware(gl)) return kit;
    gl.bindVertexArray(gl.createVertexArray());
    const make = (fs: string) => {
      const p = program(gl, VS, fs);
      gl.useProgram(p);
      ["uImg", "uDepth", "uBack"].forEach((n, i) => gl.uniform1i(gl.getUniformLocation(p, n), i));
      return p;
    };
    const prog = { edge: make(EDGE_FS), clear: make(CLEAR_FS), fill: make(FILL_FS), draw: make(FS) };
    cv.addEventListener("webglcontextlost", () => {
      kit = null;
      cache.clear();
    });
    kit = { gl, cv, prog, view: gl.getUniformLocation(prog.draw, "uView"), lod: gl.getUniformLocation(prog.draw, "uLod") };
  } catch {
    kit = null;
  }
  return kit;
}
export const canRelief = () => !!studio();

/** Prepares a picture piece by piece, so the work can be spread over several frames. */
function* prepare({ gl, prog }: Kit, img: HTMLImageElement, depth: HTMLImageElement): Generator<undefined, Ready> {
  const made: WebGLTexture[] = [];
  const make = (src?: HTMLImageElement, one = false) => {
    const t = gl.createTexture()!;
    made.push(t);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t);
    if (src) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    else gl.texStorage2D(gl.TEXTURE_2D, 10, one ? gl.R8 : gl.RGBA8, SIDE, SIDE);
    if (src) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    for (const f of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, f, gl.MIRRORED_REPEAT);
    return t;
  };
  const fb = gl.createFramebuffer();
  const run = (pass: Pass, from: WebGLTexture[], to: WebGLTexture[]) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.viewport(0, 0, SIDE, SIDE);
    [0, 1].forEach((i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, to[i] ?? null, 0));
    gl.drawBuffers(to.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    gl.useProgram(prog[pass]);
    from.forEach((t, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
    });
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE0);
    for (const t of to) {
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.generateMipmap(gl.TEXTURE_2D);
    }
  };
  let kept: WebGLTexture[] = [];
  try {
    const out: Ready = { img: make(img), depth: make(undefined, true), back: make() };
    const [raw, paint, far] = [make(depth), make(), make()];
    yield;
    run("edge", [out.img, raw], [out.depth]);
    yield;
    run("clear", [out.img, out.depth], [paint, far]);
    yield;
    run("fill", [paint, far], [out.back]);
    kept = Object.values(out);
    return out;
  } finally {
    made.filter((t) => !kept.includes(t)).forEach((t) => gl.deleteTexture(t));
    gl.deleteFramebuffer(fb);
  }
}

/** Draw a picture in relief, seen from (x, y); past about 0.4 the gaps behind things grow too wide to fill well. */
export function drawRelief(out: HTMLCanvasElement, img: HTMLImageElement, depth: HTMLImageElement, x: number, y: number, moving = false) {
  const k = studio();
  if (!k) return false;
  const { gl, cv } = k;
  let r = cache.get(img);
  if (!r) {
    const job = prepare(k, img, depth);
    let part = job.next();
    while (!part.done) part = job.next();
    r = part.value;
  }
  cache.delete(img);
  cache.set(img, r);
  if (cache.size > 32) {
    const [key, was] = cache.entries().next().value!;
    [was.img, was.depth, was.back].forEach((t) => gl.deleteTexture(t));
    cache.delete(key);
  }
  // Drawn larger than shown, so edges come out smooth; in motion a quarter of the points will do.
  const n = Math.min(SHEET, out.width * (moving ? 1 : 2));
  gl.viewport(0, 0, n, n);
  gl.useProgram(k.prog.draw);
  [r.img, r.depth, r.back].forEach((t, i) => {
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, t);
  });
  gl.uniform2f(k.view, x, y);
  gl.uniform1f(k.lod, Math.max(0, Math.log2(img.naturalWidth / out.width)));
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  const g = out.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  g.drawImage(cv, 0, SHEET - n, n, n, 0, 0, out.width, out.height);
  return true;
}

/** Pictures waiting for their depth. One gets one piece of work a frame, the nearest to the middle of the window first, and only while the page stands still. */
const queue = new Map<HTMLElement, Generator<undefined, void>>();
let current: HTMLElement | undefined;
let raf = 0;
/** When the page last moved; 0 until the first picture starts listening. */
let scrolled = 0;
function drain() {
  raf = 0;
  if (performance.now() - scrolled > 120) {
    const away = (el: HTMLElement) => Math.abs(el.getBoundingClientRect().top + el.clientHeight / 2 - innerHeight / 2);
    if (!current || !queue.has(current)) current = [...queue.keys()].reduce((a, b) => (away(b) < away(a) ? b : a));
    if (queue.get(current)!.next().done) queue.delete(current);
  }
  if (queue.size) raf = requestAnimationFrame(drain);
}

/** Give a loaded picture depth. Returns a function that takes it away again. */
export function relief(fig: HTMLElement, img: HTMLImageElement, src: string) {
  const size = fig.clientWidth;
  if (size < 96 || !canRelief()) return () => {};
  if (!scrolled) {
    scrolled = 1;
    addEventListener("scroll", () => (scrolled = performance.now()), { passive: true, capture: true });
  }
  const out = document.createElement("canvas");
  out.setAttribute("aria-hidden", "true");
  out.width = out.height = Math.min(900, Math.round(size * Math.min(2, Math.max(1.5, devicePixelRatio))));
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const tile = fig.closest<HTMLElement>(".tile");
  const host = tile ?? fig;
  let depth: HTMLImageElement | null = null;
  let gone = false;
  let frame = 0;
  // Pictures left of the middle are seen from the right and the other way round, like things on a table.
  const mid = fig.getBoundingClientRect().left + size / 2;
  // A large one faces the reader and moves less: the scenery made up behind its edges would show.
  const big = size > 230 ? 0.3 : 1;
  const rest: [number, number] = [Math.max(-0.22, Math.min(0.22, (0.5 - mid / innerWidth) * 0.6 || 0.1)) * big, -0.1 * big];
  // On its own it turns into place as it appears. In the Atlas, where wide windows have large ones too, forty turning at once would stall the GPU.
  const at: [number, number] = size > 230 && !calm && !tile ? [rest[0] < 0 ? 0.16 : -0.16, 0.04] : [...rest];
  let goal: [number, number] = rest;
  const draw = (moving: boolean) => {
    if (gone || !depth || !drawRelief(out, img, depth, at[0], at[1], moving)) return;
    if (!out.isConnected) fig.appendChild(out);
    fig.classList.add("is-deep");
  };
  const step = () => {
    frame = 0;
    const [dx, dy] = [goal[0] - at[0], goal[1] - at[1]];
    at[0] += dx * 0.12;
    at[1] += dy * 0.12;
    const moving = Math.abs(dx) + Math.abs(dy) > 0.004;
    draw(moving);
    if (!gone && moving) frame = requestAnimationFrame(step);
  };
  const turn = (to: [number, number]) => {
    goal = to;
    if (queue.has(fig)) current = fig; // Not drawn yet: it goes first.
    else frame ||= requestAnimationFrame(step);
  };
  const move = (e: PointerEvent) => {
    const r = host.getBoundingClientRect();
    turn([((e.clientX - r.left) / r.width - 0.5) * (big < 1 ? 0.3 : 0.76), ((e.clientY - r.top) / r.height - 0.5) * (big < 1 ? 0.24 : 0.6)]);
  };
  const leave = () => turn(rest);
  const first = function* (): Generator<undefined, void> {
    if (kit && !cache.has(img)) {
      cache.set(img, yield* prepare(kit, img, depth!));
      yield;
    }
    draw(false);
    if (at[0] !== goal[0]) frame ||= requestAnimationFrame(step);
  };
  void (async () => {
    depth = await loadDepth(src);
    if (gone || !depth) return; // Without its depth map the picture stays flat.
    queue.set(fig, first());
    raf ||= requestAnimationFrame(drain);
    if (calm) return;
    host.addEventListener("pointermove", move);
    host.addEventListener("pointerleave", leave);
  })();
  return () => {
    gone = true;
    queue.get(fig)?.return();
    queue.delete(fig);
    cancelAnimationFrame(frame);
    host.removeEventListener("pointermove", move);
    host.removeEventListener("pointerleave", leave);
    fig.classList.remove("is-deep");
    out.remove();
  };
}
