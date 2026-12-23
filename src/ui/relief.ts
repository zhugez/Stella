import { program } from "../galaxy/engine";

/** Where the depth map of an atlas picture lives; null for any other picture. */
export const depthOf = (src: string | null) => (src && /\/atlas\/(img|thumb)\//.test(src) ? src.replace(/\/atlas\/(img|thumb)\//, "/atlas/depth/") : null);

/** The canvas reaches past the picture by this factor, so near things can lean out over the frame. */
export const SPILL = 1.25;

const VS = "#version 300 es\nconst vec2 P[4] = vec2[4](vec2(0, 0), vec2(1, 0), vec2(0, 1), vec2(1, 1)); out vec2 q; void main(){ q = P[gl_VertexID]; gl_Position = vec4(q * 2.0 - 1.0, 0, 1); }";
/** Marches a ray into the picture's depth map (white is near) from the angle uView. */
const FS = `#version 300 es
precision highp float; in vec2 q; out vec4 o;
uniform sampler2D uImg, uDepth; uniform vec2 uView; uniform float uRound, uPx;
const float DEEP = 0.33, FRAME = 0.42; // depth of the relief, and where the picture's frame sits in it
float H(vec2 p){ return textureLod(uDepth, p, 0.0).r; }
float soft(vec2 p){ return textureLod(uDepth, p, 2.5).r; }
void main(){
  vec2 uv = (vec2(q.x, 1.0 - q.y) - 0.5) * 1.25 + 0.5, e = abs(uv - 0.5) - 0.5 + uRound;
  float win = clamp(0.5 - (length(max(e, 0.0)) + min(max(e.x, e.y), 0.0) - uRound) / uPx, 0.0, 1.0);
  vec2 dir = uView * DEEP, back = dir / max(length(dir), 1e-4), p; const int S = 56; float z = 1.0, b = 1.0;
  for (int i = 0; i <= S; i++) { z = 1.0 - float(i) / float(S); p = uv + dir * (z - FRAME); if (H(p) >= z) break; b = z; }
  float a = z; for (int i = 0; i < 6; i++) { float m = (a + b) * 0.5; if (H(uv + dir * (m - FRAME)) >= m) a = m; else b = m; }
  z = a; p = uv + dir * (z - FRAME);
  bool inside = all(greaterThanEqual(p, vec2(0.0))) && all(lessThanEqual(p, vec2(1.0)));
  float alpha = z > FRAME && inside ? 1.0 : win;
  if (alpha <= 0.0) { o = vec4(0.0); return; }
  vec2 s = p; float shade = 1.0, behind = H(p + back * 0.02);
  // The ray met the side of something: show the scenery behind it, mirrored from just beside the edge.
  if (z - behind > 0.045) { vec2 at = uv + dir * (behind - FRAME); s = p + back * 0.016 + (p - at); z = behind; shade = 0.93; }
  // Just past an edge the paint still belongs to the thing in front.
  else if (H(p - back * 0.014) - z > 0.045) { s = p + back * 0.016; shade = 0.93; }
  vec3 t = pow(texture(uImg, s).rgb, vec3(2.2));
  vec2 L = vec2(-0.5, -0.75) * DEEP; float sh = 0.0;
  for (int i = 1; i <= 14; i++) { float k = float(i) / 14.0 * 0.5; sh = max(sh, smoothstep(0.02, 0.16, H(s + L * k) - z - k) * (1.0 - k * 1.4)); }
  float ao = clamp((textureLod(uDepth, s, 4.0).r - H(s)) * 1.3, 0.0, 0.35), px = 3.0 / 256.0;
  // Slopes come from a blurred map: the fine one carries compression noise that would show as ripples.
  vec2 g = vec2(soft(s + vec2(px, 0)) - soft(s - vec2(px, 0)), soft(s + vec2(0, px)) - soft(s - vec2(0, px))) / (2.0 * px) * DEEP;
  float lit = 0.62 + 0.5 * max(dot(normalize(vec3(-clamp(g, -0.9, 0.9), 1.0)), normalize(vec3(-0.45, -0.65, 1.1))), 0.0);
  o = vec4(pow(t * lit * shade * (1.0 - 0.45 * sh) * (1.0 - ao), vec3(1.0 / 2.2)) * alpha, alpha);
}`;

type Kit = { gl: WebGL2RenderingContext; cv: HTMLCanvasElement; u: (n: string) => WebGLUniformLocation | null };
let kit: Kit | null | undefined;
/** One small context draws every picture; null when this device cannot. */
function studio(): Kit | null {
  if (kit !== undefined) return kit;
  kit = null;
  try {
    const cv = document.createElement("canvas");
    const gl = cv.getContext("webgl2", { alpha: true, antialias: false, failIfMajorPerformanceCaveat: true });
    if (!gl) return kit;
    const p = program(gl, VS, FS);
    gl.useProgram(p);
    gl.bindVertexArray(gl.createVertexArray());
    gl.uniform1i(gl.getUniformLocation(p, "uDepth"), 1);
    cv.addEventListener("webglcontextlost", () => (kit = null));
    kit = { gl, cv, u: (n) => gl.getUniformLocation(p, n) };
  } catch {
    kit = null;
  }
  return kit;
}
export const canRelief = () => !!studio();

// Pictures in use, newest last. A picture is uploaded again if it comes back after eviction.
const cache = new Map<HTMLImageElement, WebGLTexture>();
function texture({ gl }: Kit, img: HTMLImageElement) {
  let t = cache.get(img);
  if (t) cache.delete(img);
  else {
    t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    for (const f of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, f, gl.MIRRORED_REPEAT);
  }
  cache.set(img, t);
  if (cache.size > 24) {
    const [old, tex] = cache.entries().next().value!;
    gl.deleteTexture(tex);
    cache.delete(old);
  }
  return t;
}

/** Draw a picture in relief, seen from (x, y). round is the frame's corner radius as a share of its width. */
export function drawRelief(out: HTMLCanvasElement, img: HTMLImageElement, depth: HTMLImageElement, x: number, y: number, round: number) {
  const k = studio();
  if (!k) return false;
  const { gl, cv, u } = k;
  const n = out.width;
  if (cv.width !== n) cv.width = cv.height = n;
  gl.viewport(0, 0, n, n);
  const [a, b] = [texture(k, img), texture(k, depth)];
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, b);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, a);
  gl.uniform2f(u("uView"), x, y);
  gl.uniform1f(u("uRound"), round);
  gl.uniform1f(u("uPx"), SPILL / n);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  const g = out.getContext("2d")!;
  g.clearRect(0, 0, n, n);
  g.drawImage(cv, 0, 0);
  return true;
}

// Still pictures wait their turn, two a frame, so a full screen of stamps never blocks scrolling.
const queue = new Set<() => void>();
let raf = 0;
function drain() {
  raf = 0;
  for (const f of [...queue].slice(0, 2)) {
    queue.delete(f);
    f();
  }
  if (queue.size) raf = requestAnimationFrame(drain);
}

/** Give a loaded picture depth. Returns a function that takes it away again. */
export function relief(fig: HTMLElement, img: HTMLImageElement, src: string) {
  const size = fig.clientWidth;
  if (size < 96 || !canRelief()) return () => {};
  const out = document.createElement("canvas");
  out.setAttribute("aria-hidden", "true");
  out.width = out.height = Math.min(1100, Math.round(size * SPILL * Math.min(2, Math.max(1.5, devicePixelRatio))));
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const round = (parseFloat(getComputedStyle(fig).borderTopLeftRadius) || 0) / size;
  const host = fig.closest<HTMLElement>(".tile") ?? fig;
  const depth = new Image();
  let gone = false;
  let frame = 0;
  // Pictures left of the middle are seen from the right and the other way round, like things on a table.
  const mid = fig.getBoundingClientRect().left + size / 2;
  const rest: [number, number] = [Math.max(-0.3, Math.min(0.3, (0.5 - mid / innerWidth) * 0.8 || 0.1)), -0.12];
  const at: [number, number] = size > 230 && !calm ? [rest[0] < 0 ? 0.42 : -0.42, 0.1] : [...rest];
  let goal: [number, number] = rest;
  const draw = () => {
    if (gone || !drawRelief(out, img, depth, at[0], at[1], round)) return;
    if (!out.isConnected) fig.appendChild(out);
    fig.classList.add("is-deep");
  };
  const step = () => {
    frame = 0;
    const [dx, dy] = [goal[0] - at[0], goal[1] - at[1]];
    at[0] += dx * 0.12;
    at[1] += dy * 0.12;
    draw();
    if (!gone && Math.abs(dx) + Math.abs(dy) > 0.004) frame = requestAnimationFrame(step);
  };
  const move = (e: PointerEvent) => {
    const r = host.getBoundingClientRect();
    goal = [((e.clientX - r.left) / r.width - 0.5) * 0.9, ((e.clientY - r.top) / r.height - 0.5) * 0.7];
    frame ||= requestAnimationFrame(step);
  };
  const leave = () => {
    goal = rest;
    frame ||= requestAnimationFrame(step);
  };
  const first = () => {
    draw();
    if (at[0] !== rest[0]) frame ||= requestAnimationFrame(step);
  };
  depth.src = src;
  depth.decode().then(
    () => {
      if (gone) return;
      queue.add(first);
      raf ||= requestAnimationFrame(drain);
      if (calm) return;
      host.addEventListener("pointermove", move);
      host.addEventListener("pointerleave", leave);
    },
    () => undefined, // no depth map: the picture stays flat
  );
  return () => {
    gone = true;
    queue.delete(first);
    cancelAnimationFrame(frame);
    host.removeEventListener("pointermove", move);
    host.removeEventListener("pointerleave", leave);
    fig.classList.remove("is-deep");
    out.remove();
  };
}
