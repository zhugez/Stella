import { isSoftware, lookAt, multiply, perspective, program } from "../galaxy/engine";
import { depthOf } from "../atlas/depth";
import { drawRelief, loadDepth } from "../ui/relief";
import * as geo from "./geometry";
import { lightAt, type Light } from "./light";
import { BEAM_FS, BEAM_VS, DEPTH_FS, DEPTH_VS, LIT_FS, LIT_VS, SKY_FS, SKY_VS, STAR_FS, STAR_VS } from "./shaders";

export interface Stamp {
  id: string;
  word: string;
  level: string;
  img: string | null;
}
export interface SceneOptions {
  /** Folder with the paper cut-outs. */
  art: string;
  stamps: Stamp[];
  stars: { n: number; positions: Float32Array; colors: Float32Array; seeds: Float32Array };
  low: boolean;
  reducedMotion: boolean;
  /** Dress every spread for Christmas. */
  noel: boolean;
}

/** A paper piece standing on the spread. x and z are page coordinates, `h` its height; `at` is when it unfolds (0-1). */
interface Piece {
  tex: string;
  x: number;
  z: number;
  h: number;
  aspect: number;
  at: number;
  yaw?: number;
  lean?: number;
  y?: number;
  feet?: number;
  glow?: [number, number, number, number];
  stamp?: number;
}

const PIECES: Piece[] = [
  { tex: "ridge", x: 0.02, z: -0.94, h: 0.8, aspect: 1307 / 420, at: 0, feet: 0.5 },
  { tex: "cloud-a", x: -1.08, z: -0.8, y: 1.12, h: 0.3, aspect: 510 / 251, at: 0.1 },
  { tex: "apple", x: 1.02, z: -0.66, h: 0.86, aspect: 772 / 640, at: 0.12, feet: 1 },
  { tex: "cloud-b", x: 1.2, z: -0.45, y: 1.2, h: 0.24, aspect: 432 / 205, at: 0.3 },
  { tex: "pencil", x: 0.4, z: -0.52, h: 1.5, aspect: 507 / 900, at: 0.18, feet: 1, glow: [0.5, 0.42, 0.34, 0.55] },
  { tex: "lighthouse", x: -0.86, z: -0.4, h: 1.12, aspect: 576 / 760, at: 0.24, feet: 1, glow: [0.51, 0.18, 0.13, 1] },
  { tex: "bridge", x: 0.02, z: -0.12, h: 0.42, aspect: 1016 / 460, at: 0.32, feet: 1 },
  { tex: "village", x: 0.98, z: 0.0, h: 0.32, aspect: 1157 / 360, at: 0.4, feet: 1, glow: [0.5, 0.4, 0.4, 0.35] },
  { tex: "boat", x: -0.32, z: 0.2, h: 0.15, aspect: 2.02, at: 0.5, feet: 1, yaw: -0.25 },
  { tex: "trees", x: -1.05, z: 0.12, h: 0.27, aspect: 970 / 360, at: 0.44, feet: 1 },
];
/** Where today's words stand, nearest first. */
const STAMP_SPOTS = [
  { x: 0.5, z: 0.62, h: 0.74, yaw: -0.2, lean: 0.16, at: 0.62 },
  { x: 1.12, z: 0.44, h: 0.5, yaw: -0.42, lean: 0.14, at: 0.7 },
  { x: -0.4, z: 0.6, h: 0.5, yaw: 0.16, lean: 0.16, at: 0.66 },
  { x: -1.0, z: 0.56, h: 0.46, yaw: 0.34, lean: 0.14, at: 0.74 },
];
const STAMP_ASPECT = 0.82;

export type Chapter = "today" | "atlas" | "practice" | "reading" | "me" | "learn";
/** One opening of the book: what stands on it and how it is seen. */
interface Spread {
  pieces: Piece[];
  /** Depth (z) where the painted map gives way to squared paper: 9 is all map, -9 all paper. */
  sheet: number;
  balloon: [number, number, number];
}
const SPREADS: Record<Chapter, Spread> = {
  today: { pieces: PIECES, sheet: 0.42, balloon: [-0.18, 1.17, -0.42] },
  atlas: {
    sheet: 9,
    balloon: [0.3, 0.86, -0.3],
    pieces: [
      { tex: "ridge", x: 0.02, z: -0.94, h: 0.58, aspect: 1307 / 420, at: 0, feet: 0.5 },
      { tex: "cloud-b", x: 1.05, z: -0.7, y: 0.95, h: 0.24, aspect: 432 / 205, at: 0.1 },
      { tex: "lighthouse", x: -0.98, z: -0.46, h: 0.92, aspect: 576 / 760, at: 0.2, feet: 1, glow: [0.51, 0.18, 0.13, 1] },
      { tex: "village", x: 0.95, z: -0.42, h: 0.34, aspect: 1157 / 360, at: 0.3, feet: 1, glow: [0.5, 0.4, 0.4, 0.35] },
      { tex: "trees", x: -0.62, z: 0.08, h: 0.26, aspect: 970 / 360, at: 0.4, feet: 1 },
      { tex: "boat", x: 0.42, z: 0.12, h: 0.22, aspect: 2.02, at: 0.5, feet: 1, yaw: -0.25 },
      { tex: "boat", x: -0.36, z: 0.72, h: 0.18, aspect: 2.02, at: 0.6, feet: 1, yaw: 0.2 },
    ],
  },
  practice: {
    sheet: 0.05,
    balloon: [0.1, 1.2, -0.7],
    pieces: [
      { tex: "cloud-a", x: -0.45, z: -0.85, y: 1.0, h: 0.26, aspect: 510 / 251, at: 0.1 },
      { tex: "postbox", x: -1.05, z: -0.5, h: 0.98, aspect: 304 / 700, at: 0.2, feet: 1 },
      { tex: "typewriter", x: 0.72, z: -0.42, h: 0.88, aspect: 867 / 620, at: 0.3, feet: 1 },
      { tex: "inkwell", x: -0.45, z: 0.02, h: 0.5, aspect: 425 / 560, at: 0.45, feet: 1 },
    ],
  },
  reading: {
    sheet: 0.05,
    balloon: [0.5, 1.15, -0.6],
    pieces: [
      { tex: "cloud-b", x: -0.3, z: -0.85, y: 1.05, h: 0.24, aspect: 432 / 205, at: 0.1 },
      { tex: "pencil", x: -1.0, z: -0.62, h: 1.25, aspect: 507 / 900, at: 0.15, feet: 1, glow: [0.5, 0.42, 0.34, 0.55] },
      { tex: "apple", x: 1.05, z: -0.6, h: 0.72, aspect: 772 / 640, at: 0.25, feet: 1 },
      { tex: "bridge", x: 0.02, z: -0.3, h: 0.6, aspect: 1016 / 460, at: 0.35, feet: 1 },
      { tex: "trees", x: -1.0, z: 0.02, h: 0.26, aspect: 970 / 360, at: 0.45, feet: 1 },
      { tex: "inkwell", x: 1.02, z: 0.06, h: 0.42, aspect: 425 / 560, at: 0.55, feet: 1 },
    ],
  },
  me: {
    sheet: 0.05,
    balloon: [0.05, 1.05, -0.5],
    pieces: [
      { tex: "ridge", x: 0.02, z: -0.9, h: 0.7, aspect: 1307 / 420, at: 0, feet: 0.5 },
      { tex: "moon", x: 0.85, z: -0.8, y: 0.85, h: 0.56, aspect: 374 / 420, at: 0.15, glow: [0.5, 0.5, 0.9, 0.7] },
      { tex: "lighthouse", x: -0.88, z: -0.46, h: 1.1, aspect: 576 / 760, at: 0.25, feet: 1, glow: [0.51, 0.18, 0.13, 1] },
      { tex: "village", x: 0.9, z: -0.28, h: 0.36, aspect: 1157 / 360, at: 0.35, feet: 1, glow: [0.5, 0.4, 0.4, 0.35] },
      { tex: "trees", x: -0.5, z: 0.04, h: 0.26, aspect: 970 / 360, at: 0.45, feet: 1 },
    ],
  },
  learn: {
    sheet: 9,
    // Up and away: there is no room for it above a lesson.
    balloon: [0.3, 3, -0.9],
    pieces: [
      { tex: "ridge", x: 0.02, z: -0.96, h: 0.42, aspect: 1307 / 420, at: 0, feet: 0.5 },
      { tex: "cloud-a", x: -0.2, z: -0.9, y: 0.6, h: 0.13, aspect: 510 / 251, at: 0.1 },
      { tex: "lighthouse", x: -0.56, z: -0.6, h: 0.47, aspect: 576 / 760, at: 0.15, feet: 1, glow: [0.51, 0.18, 0.13, 1] },
      { tex: "village", x: 0.16, z: -0.62, h: 0.2, aspect: 1157 / 360, at: 0.25, feet: 1, glow: [0.5, 0.4, 0.4, 0.35] },
      { tex: "trees", x: -0.98, z: -0.3, h: 0.26, aspect: 970 / 360, at: 0.3, feet: 1 },
      { tex: "postbox", x: 0.94, z: -0.2, h: 0.52, aspect: 304 / 700, at: 0.35, feet: 1 },
    ],
  },
};
/** Christmas: pieces that stand in for others on each spread, or join them. */
const xtree = { tex: "xtree", aspect: 553 / 900, feet: 1, glow: [0.5, 0.55, 0.62, 1.1] } satisfies Partial<Piece>;
const snowman = { tex: "snowman", aspect: 459 / 640, feet: 1 } satisfies Partial<Piece>;
const sleigh = { tex: "sleigh", aspect: 991 / 480 } satisfies Partial<Piece>;
const NOEL: Record<Chapter, { out: string[]; in: Piece[] }> = {
  today: { out: ["pencil", "cloud-a", "trees"], in: [{ ...xtree, x: 0.42, z: -0.5, h: 1.42, at: 0.18 }, { ...sleigh, x: -0.95, z: -0.7, y: 1.26, h: 0.4, at: 0.3 }, { ...snowman, x: -0.68, z: 0.2, h: 0.56, at: 0.44 }] },
  atlas: { out: ["cloud-b"], in: [{ ...xtree, x: 0.34, z: -0.5, h: 0.98, at: 0.25 }, { ...sleigh, x: 1.02, z: -0.7, y: 0.92, h: 0.34, at: 0.35 }, { ...snowman, x: 1.05, z: 0.2, h: 0.42, at: 0.5 }] },
  practice: { out: ["cloud-a", "inkwell"], in: [{ ...xtree, x: -0.42, z: -0.6, h: 1.16, at: 0.15 }, { ...sleigh, x: 0.62, z: -0.8, y: 1.05, h: 0.36, at: 0.3 }, { ...snowman, x: -0.5, z: 0.04, h: 0.52, at: 0.45 }] },
  reading: { out: ["pencil", "cloud-b", "inkwell"], in: [{ ...xtree, x: -0.95, z: -0.62, h: 1.22, at: 0.15 }, { ...sleigh, x: -0.05, z: -0.85, y: 0.98, h: 0.36, at: 0.3 }, { ...snowman, x: 1.0, z: 0.06, h: 0.56, at: 0.55 }] },
  me: { out: ["trees"], in: [{ ...xtree, x: -0.3, z: -0.5, h: 1.0, at: 0.2 }, { ...snowman, x: -0.6, z: 0.06, h: 0.48, at: 0.45 }] },
  learn: { out: ["trees", "postbox", "cloud-a"], in: [{ ...xtree, x: 0.62, z: -0.6, h: 0.47, at: 0.2 }, { ...sleigh, x: 0.26, z: -0.9, y: 0.5, h: 0.16, at: 0.3 }, { ...xtree, x: -0.95, z: -0.16, h: 0.66, at: 0.3 }, { ...snowman, x: 0.93, z: -0.12, h: 0.42, at: 0.4 }] },
};
const NOEL_CUTS = ["xtree", "snowman", "sleigh"];
const dress = (c: Chapter): Spread => ({ ...SPREADS[c], pieces: [...SPREADS[c].pieces.filter((p) => !NOEL[c].out.includes(p.tex)), ...NOEL[c].in] });
const CUTS = ["ridge", "cloud-a", "cloud-b", "apple", "pencil", "lighthouse", "bridge", "village", "boat", "trees", "balloon", "inkwell", "typewriter", "postbox", "moon"];
const COMPASS = { x: -1.3, z: 1.46, r: 0.27 };
/** From this width the text sits beside the book (see .journey.is-book); below it the book is centred. */
const WIDE = 1000;

const translate = (x: number, y: number, z: number) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
const scale = (x: number, y: number, z = 1) => new Float32Array([x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1]);
const rotX = (a: number) => new Float32Array([1, 0, 0, 0, 0, Math.cos(a), Math.sin(a), 0, 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1]);
const rotY = (a: number) => new Float32Array([Math.cos(a), 0, -Math.sin(a), 0, 0, 1, 0, 0, Math.sin(a), 0, Math.cos(a), 0, 0, 0, 0, 1]);
const rotZ = (a: number) => new Float32Array([Math.cos(a), Math.sin(a), 0, 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
const chain = (...m: Float32Array[]) => m.reduce((a, b) => multiply(a, b));
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
/** Paper springs a little past upright, then settles. */
const settle = (t: number) => (t >= 1 ? 1 : 1 - Math.exp(-6.5 * t) * Math.cos(t * 9));

const load = (src: string) =>
  new Promise<HTMLImageElement>((ok, no) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => no(new Error(src));
    i.src = src;
  });

/** A perforated stamp with the word's picture. */
async function stampArt(s: Stamp, i: number) {
  const W = 512;
  const H = Math.round(W / STAMP_ASPECT);
  const c = Object.assign(document.createElement("canvas"), { width: W, height: H });
  const g = c.getContext("2d")!;
  g.fillStyle = "#fffaf0";
  g.fillRect(0, 0, W, H);
  const m = 40;
  const pic = s.img && (await load(s.img).catch(() => null));
  g.fillStyle = "#24507a";
  const side = W - 2 * m;
  const far = depthOf(s.img);
  const depth = pic && far && (await loadDepth(far));
  const deep = Object.assign(document.createElement("canvas"), { width: side, height: side });
  // Printed in relief as the camera will see it: from the left and above, less the stamp's own turn.
  if (pic && depth && drawRelief(deep, pic, depth, clamp(-0.23 - STAMP_SPOTS[i].yaw, -0.32, 0.32), -0.24)) g.drawImage(deep, m, m);
  else if (pic) g.drawImage(pic, m, m, side, side);
  else g.fillRect(m, m, W - 2 * m, W - 2 * m);
  g.fillStyle = "#1c2940";
  g.textBaseline = "alphabetic";
  let size = 104;
  const face = (px: number) => `600 ${px}px "Fraunces Variable", Georgia, serif`;
  do g.font = face(--size);
  while (g.measureText(s.word).width > W - 2 * m - 84);
  g.fillText(s.word, m, H - 52);
  g.font = face(42);
  g.fillStyle = "#a83b27";
  g.textAlign = "right";
  g.fillText(s.level, W - m, H - 54);
  g.globalCompositeOperation = "destination-out";
  const hole = (x: number, y: number) => {
    g.beginPath();
    g.arc(x, y, 10.5, 0, 7);
    g.fill();
  };
  const nx = 16;
  const ny = Math.round((nx * H) / W);
  for (let i = 0; i <= nx; i++) [0, H].forEach((y) => hole((i * W) / nx, y));
  for (let i = 0; i <= ny; i++) [0, W].forEach((x) => hole(x, (i * H) / ny));
  return c;
}

/** The compass face: 24 hours, midnight at the top. */
function dialArt() {
  const c = Object.assign(document.createElement("canvas"), { width: 512, height: 512 });
  const g = c.getContext("2d")!;
  g.fillStyle = "#f7efdc";
  g.fillRect(0, 0, 512, 512);
  g.translate(256, 256);
  g.strokeStyle = g.fillStyle = "#1c2940";
  for (let i = 0; i < 48; i++) {
    g.save();
    g.rotate((i / 48) * Math.PI * 2);
    g.fillRect(-1.5, -238, i % 12 ? 3 : 6, i % 2 ? 10 : 20);
    g.restore();
  }
  const ray = (len: number, w: number, a: number, col: string) => {
    for (let k = 0; k < 4; k++)
      for (const s of [-1, 1]) {
        g.save();
        g.rotate(a + (k * Math.PI) / 2);
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(s * w, -w);
        g.lineTo(0, -len);
        g.fillStyle = s < 0 ? col : "#e9dcc0";
        g.fill();
        g.stroke();
        g.restore();
      }
  };
  ray(110, 22, Math.PI / 4, "#a83b27");
  ray(180, 34, 0, "#24507a");
  return c;
}

interface Gpu {
  vao: WebGLVertexArrayObject;
  count: number;
}
type Uniforms = Record<string, WebGLUniformLocation | null>;

export class BookScene {
  private gl: WebGL2RenderingContext;
  private prog: Record<"lit" | "depth" | "sky" | "star" | "beam", { p: WebGLProgram; u: Uniforms }>;
  private mesh: Record<string, Gpu> = {};
  private tex: Record<string, WebGLTexture> = {};
  private shadow: { fb: WebGLFramebuffer; tex: WebGLTexture; size: number };
  private spreads = SPREADS;
  private chapter: Chapter = "today";
  private prev: Chapter = "today";
  /** Progress of the page being turned, and which way it goes. */
  private turn = 1;
  private dir = 1;
  private frame: { x: number; y: number; w: number; h: number } | null = null;
  private scroll = 0;
  /** Eased camera: lens, distance, lens shift x and y, yaw, pitch, target x, y and z, share of the desk view. */
  private pose: number[] = [];
  private raf = 0;
  private dirty = true;
  private ready = false;
  private gone = false;
  private w = 1;
  private h = 1;
  private hour = 9;
  private hourGoal = 9;
  /** Where a glide to another hour began, and how far it is (0-1). */
  private hourFrom = 9;
  private hourT = 1;
  private openT = 0;
  private opening = false;
  private tilt = { x: 0, y: 0, gx: 0, gy: 0 };
  private lift = [0, 0, 0, 0];
  private hover = -1;
  private last = 0;
  private slow = 0;
  /** Progress of the beam's one turn across the book after dark. */
  private sweep = 0;
  private night = 0;
  /** Every lamp flares up after a right answer, then dies down. */
  private flare = 0;
  private still: boolean;
  private maxDpr: number;
  private vp = new Float32Array(16);
  /** What the shadow map was last drawn from. */
  private cast = "";
  /** Called when the light changes, so the page around the canvas can follow. */
  onLight?: (l: Light) => void;
  onFrame?: () => void;

  constructor(
    private canvas: HTMLCanvasElement,
    private o: SceneOptions,
  ) {
    const gl = canvas.getContext("webgl2", { antialias: true, alpha: false, powerPreference: "high-performance", failIfMajorPerformanceCaveat: true });
    if (!gl || isSoftware(gl)) throw new Error("webgl2");
    this.gl = gl;
    this.maxDpr = o.low ? 1.5 : 2;
    this.still = o.reducedMotion;
    if (o.noel) this.spreads = Object.fromEntries((Object.keys(SPREADS) as Chapter[]).map((c) => [c, dress(c)])) as typeof SPREADS;
    const make = (vs: string, fs: string) => {
      const p = program(gl, vs, fs);
      const u: Uniforms = {};
      const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
      for (let i = 0; i < n; i++) {
        const name = gl.getActiveUniform(p, i)!.name.replace("[0]", "");
        u[name] = gl.getUniformLocation(p, name);
      }
      return { p, u };
    };
    this.prog = { lit: make(LIT_VS, LIT_FS), depth: make(DEPTH_VS, DEPTH_FS), sky: make(SKY_VS, SKY_FS), star: make(STAR_VS, STAR_FS), beam: make(BEAM_VS, BEAM_FS) };
    const r = COMPASS.r;
    const parts: Record<string, geo.Mesh> = {
      pageL: geo.page(-1), pageR: geo.page(1), blockL: geo.block(-1), blockR: geo.block(1), coverL: geo.cover(-1), coverR: geo.cover(1), card: geo.card(), ground: geo.ground(5),
      ribbon: geo.box(-0.035, 0.035, 0.05, 0.056, 0.9, 1.34),
      dial: geo.disc(r * 0.86, 0.05),
      ring: geo.lathe([[r * 0.98, 0], [r * 1.03, 0.02], [r * 1.03, 0.06], [r, 0.082], [r * 0.93, 0.088], [r * 0.87, 0.075], [r * 0.86, 0.05]]),
      needle: geo.box(-0.007, 0.007, 0.066, 0.072, -r * 0.7, r * 0.16),
      cap: geo.lathe([[0.024, 0.06], [0.024, 0.078], [0.012, 0.088], [0, 0.09]], 24),
    };
    for (const [k, m] of Object.entries(parts)) this.mesh[k] = this.upload(m.data, m.count, [3, 3, 2]);
    const s = o.stars;
    const star = new Float32Array(s.n * 7);
    for (let i = 0; i < s.n; i++) star.set([...s.positions.subarray(i * 3, i * 3 + 3), ...s.colors.subarray(i * 3, i * 3 + 3), s.seeds[i]], i * 7);
    this.mesh.stars = this.upload(star, s.n, [3, 3, 1]);
    const size = o.low ? 1024 : 2048;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size, size);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, f, gl.LINEAR);
    for (const f of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, f, gl.CLAMP_TO_EDGE);
    const fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.shadow = { fb, tex, size };
  }

  private upload(data: Float32Array, count: number, sizes: number[]): Gpu {
    const gl = this.gl;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const stride = sizes.reduce((a, b) => a + b) * 4;
    let at = 0;
    sizes.forEach((n, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride, at);
      at += n * 4;
    });
    gl.bindVertexArray(null);
    return { vao, count };
  }

  private texture(img: TexImageSource) {
    const gl = this.gl;
    this.cast = "";
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    for (const f of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, f, gl.CLAMP_TO_EDGE);
    const an = gl.getExtension("EXT_texture_filter_anisotropic");
    if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    return t;
  }

  async loadArt() {
    await document.fonts.load('600 40px "Fraunces Variable"').catch(() => undefined);
    const jobs: [string, Promise<TexImageSource>][] = [
      ...["map", ...CUTS, ...(this.o.noel ? NOEL_CUTS : [])].map((n): [string, Promise<TexImageSource>] => [n, load(`${this.o.art}/${n}.webp`)]),
      ...this.o.stamps.slice(0, STAMP_SPOTS.length).map((s, i): [string, Promise<TexImageSource>] => [`stamp${i}`, stampArt(s, i)]),
      ["dial", Promise.resolve(dialArt())],
    ];
    const art = await Promise.all(jobs.map(async ([k, p]) => [k, await p] as const));
    if (this.gone) return;
    for (const [k, img] of art) this.tex[k] = this.texture(img);
    this.ready = true;
    this.wake();
  }

  /** Jump to an hour, or glide there. */
  setHour(h: number, glide = false) {
    this.hourGoal = h;
    this.hourFrom = this.hour;
    this.hourT = 0;
    if (!glide || this.still) this.hour = h;
    this.wake();
  }

  /** Turn to a chapter: 1 leafs forward, -1 back. The latest call wins. */
  go(to: Chapter, dir: number) {
    if (!this.ready || this.still || this.openT < 1) {
      this.prev = to;
      this.turn = 1;
    } else if (this.turn >= 0.5) {
      this.prev = this.chapter;
      this.dir = dir;
      this.turn = 0;
    }
    this.chapter = to;
    this.wake();
  }

  /** Where the page wants the book, in document pixels, and how far it has scrolled. */
  setView(frame: BookScene["frame"], scroll: number) {
    const was = this.goal();
    this.frame = frame;
    this.scroll = scroll;
    // Down on the paper the camera rests, so scrolling further leaves the picture as it is.
    if (this.goal().some((v, i) => v !== was[i])) this.wake();
  }

  async setStamps(stamps: Stamp[]) {
    const list = stamps.slice(0, STAMP_SPOTS.length);
    const art = await Promise.all(list.map(stampArt));
    if (this.gone) return;
    art.forEach((c, i) => {
      this.gl.deleteTexture(this.tex[`stamp${i}`] ?? null);
      this.tex[`stamp${i}`] = this.texture(c);
    });
    this.o.stamps = list;
    this.wake();
  }

  /** How far the camera has gone down to the paper, 0 to 1. */
  get desk() {
    return this.pose[9] ?? 1;
  }

  /** Whether today's stamps and the compass can be clicked. */
  get hot() {
    return this.ready && this.chapter === "today" && this.turn === 1 && this.desk < 0.35;
  }

  cheer() {
    if (this.still) return;
    this.flare = 1;
    this.wake();
  }

  open(instant = false) {
    this.opening = true;
    if (instant || this.still) this.openT = 1;
    this.wake();
  }

  /** Lean the camera; x and y are -1 to 1. */
  setTilt(x: number, y: number) {
    if (this.still) return;
    this.tilt.gx = x;
    this.tilt.gy = y;
    this.wake();
  }

  /** Raise the stamp under the pointer; -1 for none. */
  setHover(i: number) {
    this.hover = i;
    this.wake();
  }

  resize() {
    const r = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, this.maxDpr);
    this.w = Math.max(1, r.width);
    this.h = Math.max(1, r.height);
    const [W, H] = [Math.round(this.w * dpr), Math.round(this.h * dpr)];
    // Setting a size, even the same one, drops the picture and waits for the GPU to finish everything.
    if (this.canvas.width === W && this.canvas.height === H) return;
    this.canvas.width = W;
    this.canvas.height = H;
    this.wake();
  }

  /** Draw until everything has settled, then stop. */
  wake() {
    this.dirty = true;
    if (!this.raf && this.ready) this.raf = requestAnimationFrame((t) => this.tick(t));
  }

  /** Stop drawing until something wakes the scene again. */
  pause() {
    cancelAnimationFrame(this.raf);
    this.raf = this.last = 0;
  }

  destroy() {
    this.pause();
    this.gone = true;
    this.ready = false;
    this.onLight = this.onFrame = undefined;
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }

  private tick(now: number) {
    this.raf = 0;
    const real = (now - (this.last || now)) / 1000;
    const dt = Math.min(0.05, real);
    this.last = now;
    // A device that cannot keep up gets fewer pixels, then no animation: queued frames delay page changes.
    // Quick frames win the count back; a gap over 2 s is a hidden tab, not a slow frame.
    if (real > 0.045 && real < 2) this.slow++;
    else if (real > 0) this.slow = Math.max(0, this.slow - 1);
    if (this.slow >= 6 && this.maxDpr > 1) {
      this.maxDpr = 1;
      this.resize();
    }
    if (this.slow >= 12 && !this.still) {
      this.still = true;
      this.hour = this.hourGoal;
      this.tilt.gx = this.tilt.x;
      this.tilt.gy = this.tilt.y;
      if (this.opening) this.openT = 1;
      this.turn = 1;
      this.dirty = true;
    }
    if (this.opening && this.openT < 1) {
      this.openT = Math.min(1, this.openT + Math.min(0.4, real) / 2.1);
      this.dirty = true;
    }
    if (this.night < 0.05) this.sweep = 0;
    else if (this.night > 0.5 && this.openT > 0.85 && this.sweep < 1) {
      this.sweep = this.still ? 1 : Math.min(1, this.sweep + Math.min(0.4, real) / 2.2);
      this.dirty = true;
    }
    const T = this.tilt;
    const k = 1 - Math.exp(-dt * 5);
    if (Math.abs(T.gx - T.x) + Math.abs(T.gy - T.y) > 0.002) {
      T.x += (T.gx - T.x) * k;
      T.y += (T.gy - T.y) * k;
      this.dirty = true;
    }
    this.lift.forEach((v, i) => {
      const goal = i === this.hover ? 1 : 0;
      if (Math.abs(goal - v) < 0.004) return;
      this.lift[i] = this.still ? goal : v + (goal - v) * (1 - Math.exp(-dt * 11));
      this.dirty = true;
    });
    if (this.flare > 0) {
      this.flare = Math.max(0, this.flare - dt / 1.5);
      this.dirty = true;
    }
    if (this.turn < 1) {
      this.turn = this.still ? 1 : Math.min(1, this.turn + Math.min(0.4, real) / 1.15);
      this.dirty = true;
    }
    const goal = this.goal();
    const far = Math.max(...goal.map((v, i) => Math.abs(v - (this.pose[i] ?? 9))));
    if (this.still || !this.pose.length || far < 0.003) this.pose = goal;
    else this.pose = this.pose.map((v, i) => v + (goal[i] - v) * (1 - Math.exp(-dt * 7)));
    if (far >= 0.003) this.dirty = true;
    if (this.hour !== this.hourGoal) {
      // Even time for the whole way, so the sunset in the middle can be seen.
      const k = (this.hourT = Math.min(1, this.hourT + Math.min(0.4, real) / 1.7));
      this.hour = k === 1 ? this.hourGoal : this.hourFrom + (this.hourGoal - this.hourFrom) * k * k * (3 - 2 * k);
      this.dirty = true;
    }
    if (this.dirty) {
      this.dirty = false;
      this.draw(now / 1000);
      this.onFrame?.();
      this.raf = requestAnimationFrame((t) => this.tick(t));
    } else this.last = 0;
  }

  /** Projects a world point to CSS pixels. */
  toScreen(x: number, y: number, z: number) {
    const m = this.vp;
    const w = m[3] * x + m[7] * y + m[11] * z + m[15];
    return { x: ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w * 0.5 + 0.5) * this.w, y: (0.5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w * 0.5) * this.h };
  }

  /** Screen box of a stamp, for the real buttons laid over the canvas. */
  stampBox(i: number) {
    const p = STAMP_SPOTS[i];
    const y = geo.pageY(p.x) + this.lift[i] * 0.07;
    const hw = (p.h * STAMP_ASPECT) / 2;
    const pts = [[-hw, 0], [hw, 0], [-hw, p.h], [hw, p.h]].map(([dx, dy]) => this.toScreen(p.x + dx * Math.cos(p.yaw), y + dy * Math.cos(p.lean), p.z - dy * Math.sin(p.lean) - dx * Math.sin(p.yaw)));
    const xs = pts.map((q) => q.x);
    const ys = pts.map((q) => q.y);
    return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  }

  /** On phones the other chapters have their title where the compass would lie. */
  private compassSize(): [number, number, number] {
    const k = this.w >= WIDE || this.chapter === "today" ? 1 : 1e-4;
    return [k, k, k];
  }

  private compassX() {
    return this.w >= WIDE ? COMPASS.x : -0.92;
  }

  compassScreen() {
    const x = this.compassX();
    const c = this.toScreen(x, 0.06, COMPASS.z);
    const e = this.toScreen(x + COMPASS.r, 0.06, COMPASS.z);
    return { ...c, r: Math.hypot(e.x - c.x, e.y - c.y) };
  }

  private half(side: number) {
    const a = 1.05 * (1 - settle(clamp(this.openT / 0.42)));
    return rotZ(side < 0 ? -a : a);
  }

  private pieceModel(p: Piece, t: number) {
    const up = p.stamp === undefined ? 0 : this.lift[p.stamp];
    const y = p.y === undefined ? (Math.abs(p.x) < 0.1 ? 0.12 : geo.pageY(p.x) - 0.004 + up * 0.07) : p.y * t;
    const local = chain(translate(p.x, y, p.z), rotY(p.yaw ?? 0), rotX(-(p.lean ?? 0) - (1 - t) * 1.5), scale(p.h * p.aspect, p.h));
    return Math.abs(p.x) < 0.1 ? local : multiply(this.half(Math.sign(p.x)), local);
  }

  /** Everything standing now, back to front: the old chapter folds down before the new one stands up. */
  private standing() {
    const of = (c: Chapter) => (c === "today" ? [...this.spreads.today.pieces, ...STAMP_SPOTS.slice(0, this.o.stamps.length).map((p, i): Piece => ({ ...p, tex: `stamp${i}`, aspect: STAMP_ASPECT, feet: 1, stamp: i }))] : this.spreads[c].pieces);
    const turning = this.turn < 1;
    const rise = (p: Piece) => (turning ? settle(clamp((this.turn - 0.5 - p.at * 0.28) / 0.29)) : settle(clamp((this.openT - 0.16 - p.at * 0.55) / 0.42)));
    const all = of(this.chapter).map((p) => ({ p, t: rise(p) }));
    if (turning) all.push(...of(this.prev).map((p) => ({ p, t: 1 - clamp(this.turn / 0.34) ** 2 })));
    return all.filter(({ t }) => !turning || t > 0.01).sort((a, b) => a.p.z - b.p.z).map(({ p, t }) => ({ p, t, m: this.pieceModel(p, t) }));
  }

  /** The camera the page asks for: the book inside its box, then down onto the paper as the page scrolls. */
  private goal() {
    const [W, H] = [this.w, this.h];
    const lens = Math.tan((17 * Math.PI) / 180);
    const desk = [lens, Math.min(3.14 / (1.3 * 2 * lens * (W / H)), 2 / (1.25 * 2 * lens)), 0, 0, 0, 70, W < WIDE ? 0.7 : 0, 0.1, 0.3, 1];
    const f = this.frame;
    // A lesson lies in front of the scene: the camera stands low, and the shift lifts the horizon above the lesson.
    if (!f) return this.chapter === "learn" ? [lens, W >= WIDE ? 2.75 / (2 * lens * Math.max(1.8, W / H)) : 1.9 / (2 * lens * (W / H)), 0, W >= WIDE ? -0.56 : -0.74, 0, 13, 0, 0.36, -0.6, 0] : desk;
    const hero = this.chapter === "today";
    const wide = hero && W >= WIDE;
    const tan = Math.tan(((hero && !wide ? 17 : 15) * Math.PI) / 180);
    const share = wide ? 0.6 : 0.97;
    const dist = Math.max(3.34 / share / (2 * tan * (f.w / f.h)), (hero ? 3.3 / 0.86 : 2.95) / (2 * tan));
    const x = ((f.x + f.w / 2) / W) * 2 - 1;
    const y = 1 - ((f.y + f.h / 2) / H) * 2;
    // Shift the lens instead of the book, so the perspective stays centred on the spine.
    const view = [(tan * H) / f.h, dist, (wide ? -0.29 : 0) * (f.w / W) - x, ((wide ? 0.02 : 0.13) * f.h) / H - y, hero && !wide ? -5 : -13, hero ? 25 : 30, 0, wide ? 0.42 : 0.5, 0.05, 0];
    const s = clamp(this.scroll / (H * 0.7));
    const k = s * s * (3 - 2 * s);
    return view.map((v, i) => v + (desk[i] - v) * k);
  }

  private camera() {
    const [lens, dist, sx, sy, yaw0, pitch0, cx, cy, cz, low] = this.pose;
    const yaw = (yaw0 + this.tilt.x * (8 - 5 * low)) * (Math.PI / 180);
    const pitch = (pitch0 + this.tilt.y * (4 - 2 * low)) * (Math.PI / 180);
    const eye = [cx + dist * Math.cos(pitch) * Math.sin(yaw), cy + dist * Math.sin(pitch), cz + dist * Math.cos(pitch) * Math.cos(yaw)];
    const proj = perspective(2 * Math.atan(lens), this.w / this.h, 0.3, 40);
    proj[8] = sx;
    proj[9] = sy;
    this.vp = multiply(proj, lookAt(eye[0], eye[1], eye[2], cx, cy, cz));
    return { eye, wide: this.w >= WIDE };
  }

  private draw(time: number) {
    const { gl, prog, mesh, tex } = this;
    const L = lightAt(this.hour);
    this.night = L.night;
    this.onLight?.(L);
    const { eye, wide } = this.camera();
    const rad = Math.PI / 180;
    const sun = [Math.sin(L.az * rad) * Math.cos(L.el * rad), Math.sin(L.el * rad), Math.cos(L.az * rad) * Math.cos(L.el * rad)];
    const R = 2.35;
    const ortho = new Float32Array([1 / R, 0, 0, 0, 0, 1 / R, 0, 0, 0, 0, -1 / 5, 0, 0, 0, 0, 1]);
    const sunVP = multiply(ortho, lookAt(sun[0] * 0.1, sun[1] * 0.1 + 0.35, sun[2] * 0.1 + 0.1, 0, 0.35, 0.1));
    const I = translate(0, 0, 0);
    const [left, right] = [this.half(-1), this.half(1)];
    const turning = this.turn < 1;
    const flip = this.turn * this.turn * (3 - 2 * this.turn);
    const [now, was] = [this.spreads[this.chapter], this.spreads[this.prev]];
    // The earlier chapter lies on the left, the later one on the right, and the leaf between them has one on each side.
    const [before, after] = !turning ? [now, now] : this.dir > 0 ? [was, now] : [now, was];
    const leaf = this.dir > 0 ? flip : 1 - flip;
    const [bx, by, bz] = now.balloon.map((v, i) => (turning ? was.balloon[i] + (v - was.balloon[i]) * flip : v));
    const balloon = (k: number) => chain(translate(bx, by - 0.42 * (1 - settle(clamp((this.openT - 0.5) / 0.5))), bz), rotY(0.5 + (k * Math.PI) / 3), scale(0.48 * (395 / 560), 0.48));
    const comp = chain(translate(this.compassX(), 0, COMPASS.z), scale(...this.compassSize()));
    const cards = this.standing();

    const use = (p: { p: WebGLProgram; u: Uniforms }) => (gl.useProgram(p.p), p.u);
    const put = (m: Gpu, n = 1) => {
      gl.bindVertexArray(m.vao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, m.count, n);
    };
    const bind = (t: WebGLTexture) => {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, t);
    };

    let u: Uniforms;
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);

    // 1. depth from the light; a moving camera leaves the shadows where they are, so the last map still holds
    const cast = [this.hour, this.openT, this.turn, this.dir, this.chapter, this.prev, wide, ...this.lift].join();
    if (cast !== this.cast) {
      this.cast = cast;
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadow.fb);
      gl.viewport(0, 0, this.shadow.size, this.shadow.size);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      u = use(prog.depth);
      gl.uniformMatrix4fv(u.uVP, false, sunVP);
      gl.uniform1i(u.uTex, 0);
      gl.uniform1i(u.uCut, 0);
      gl.uniform1f(u.uLeaf, -1);
      gl.uniform1f(u.uBend, this.dir * 0.7);
      bind(tex.map);
      const solid = (m: Float32Array, ...names: string[]) => {
        gl.uniformMatrix4fv(u.uModel, false, m);
        names.forEach((n) => put(mesh[n]));
      };
      solid(left, "pageL", "blockL", "coverL");
      solid(right, "pageR", "blockR", "coverR");
      solid(comp, "ring");
      if (turning) {
        gl.uniform1f(u.uLeaf, leaf);
        solid(I, "pageR");
        gl.uniform1f(u.uLeaf, -1);
      }
      gl.uniform1i(u.uCut, 1);
      const cutout = (t: string, m: Float32Array) => {
        bind(tex[t]);
        gl.uniformMatrix4fv(u.uModel, false, m);
        put(mesh.card);
      };
      cards.forEach(({ p, m }) => cutout(p.tex, m));
      [0, 1, 2].forEach((k) => cutout("balloon", balloon(k)));
    }

    // 2. sky and stars
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    u = use(prog.sky);
    gl.uniform3fv(u.uPage, L.page);
    gl.uniform3fv(u.uAir, L.air);
    gl.uniform3fv(u.uHorizon, L.horizon);
    gl.uniform2f(u.uCentre, 0.53 - this.pose[2] / 2, 0.64 - this.pose[3] / 2);
    gl.uniform1f(u.uAspect, wide ? this.w / this.h : 0.9);
    gl.bindVertexArray(mesh.card.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    u = use(prog.star);
    gl.uniformMatrix4fv(u.uVP, false, this.vp);
    gl.uniformMatrix4fv(u.uModel, false, chain(translate(0.3, 2.1, -3.4), rotZ(-0.24), rotX(1.12), rotY(0.5), scale(3.6, 3.6, 3.6)));
    gl.uniform1f(u.uSize, (this.canvas.width / this.w) * (wide ? 4.4 : 3.4));
    gl.uniform1f(u.uTime, this.still ? 0 : time);
    gl.uniform1f(u.uAlpha, L.night);
    gl.uniform1f(u.uTop, 1 - (2 * 68) / this.h);
    gl.bindVertexArray(mesh.stars.vao);
    gl.drawArrays(gl.POINTS, 0, mesh.stars.count);

    // 3. the lit scene
    gl.enable(gl.DEPTH_TEST);
    u = use(prog.lit);
    gl.uniform1i(u.uTex, 0);
    gl.uniform1i(u.uShadow, 1);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.shadow.tex);
    gl.uniformMatrix4fv(u.uVP, false, this.vp);
    gl.uniformMatrix4fv(u.uSunVP, false, sunVP);
    gl.uniform3fv(u.uEye, eye);
    gl.uniform3fv(u.uSunDir, sun);
    gl.uniform3fv(u.uSun, L.sun);
    gl.uniform3fv(u.uSky, L.sky);
    gl.uniform3fv(u.uBounce, L.bounce);
    gl.uniform3fv(u.uShade, L.shade);
    const warm = 1 + this.flare * this.flare * 1.3;
    gl.uniform3f(u.uLamp, 1.5 * warm, 0.92 * warm, 0.42 * warm);
    const house = now.pieces.find((p) => p.tex === "lighthouse");
    const lamp = house ? [house.x, geo.pageY(house.x) + house.h * 0.82, house.z + 0.12] : [0, 40, 0];
    gl.uniform3fv(u.uLampPos, lamp);
    gl.uniform1f(u.uDark, L.night);
    gl.uniform1f(u.uNight, Math.max(L.night, this.flare * 0.7));
    // The beam turns from the hills to today's first stamp, then rests there.
    const goal = STAMP_SPOTS[0];
    const rest = Math.atan2(goal.z - lamp[2], goal.x - lamp[0]);
    const swing = this.sweep * this.sweep * (3 - 2 * this.sweep);
    const aim = rest - (1 - swing) * 1.9;
    const lit = house ? L.night * clamp((this.openT - 0.6) / 0.3) * clamp(this.turn * 4 - 3) : 0;
    gl.uniform3f(u.uBeam, Math.cos(aim), Math.sin(aim), lit * (1 - 0.35 * swing));
    gl.uniform1f(u.uSoft, L.night > 0.5 ? 0.0042 : 0.0026);
    gl.uniform1f(u.uFade, 1);
    const feet = new Float32Array(14 * 4);
    cards.filter(({ p }) => p.feet).slice(0, 14).forEach(({ p, t }, i) => feet.set([p.x, p.z, (p.h * p.aspect) / 2 - 0.05, p.feet! * t * clamp(this.openT * 1.5 - 0.5)], i * 4));
    gl.uniform4fv(u.uFeet, feet);
    gl.uniform1i(u.uBoth, 0);
    gl.uniform1f(u.uShells, 1);
    gl.uniform4f(u.uGlow, 0, 0, 1, 0);
    gl.uniform1f(u.uLeaf, -1);
    gl.uniform1f(u.uBend, this.dir * 0.7);
    gl.uniform1i(u.uMirror, 0);
    // A lesson stands in deep snow.
    const deep = (c: Chapter) => (c === "learn" ? 2.5 : 1);
    gl.uniform1f(u.uSnow, this.o.noel ? deep(this.prev) + (deep(this.chapter) - deep(this.prev)) * (turning ? flip : 1) : 0);
    const paint = (mode: number, m: Float32Array, names: string[], color?: [number, number, number]) => {
      gl.uniform1i(u.uMode, mode);
      gl.uniformMatrix4fv(u.uModel, false, m);
      if (color) gl.uniform3f(u.uColor, ...color);
      names.forEach((n) => put(mesh[n]));
    };
    gl.depthMask(false);
    paint(4, I, ["ground"]);
    gl.depthMask(true);
    const navy: [number, number, number] = [0.018, 0.045, 0.1];
    paint(2, left, ["coverL"], navy);
    paint(2, right, ["coverR"], navy);
    paint(2, chain(translate(0.02, 0.035, 1.06), rotX(0.12), translate(0, -0.05, -1.06)), ["ribbon"], [0.42, 0.06, 0.03]);
    paint(1, left, ["blockL"]);
    paint(1, right, ["blockR"]);
    bind(tex.map);
    gl.uniform1f(u.uSheet, before.sheet);
    paint(0, left, ["pageL"]);
    gl.uniform1f(u.uSheet, after.sheet);
    paint(0, right, ["pageR"]);
    if (turning) {
      // The right page is wound clockwise from above, so its printed top is the "back" face.
      gl.uniform1f(u.uLeaf, leaf);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.FRONT);
      gl.uniform1f(u.uSheet, before.sheet);
      paint(0, I, ["pageR"]);
      gl.cullFace(gl.BACK);
      gl.uniform1f(u.uSheet, after.sheet);
      gl.uniform1i(u.uMirror, 1);
      paint(0, I, ["pageR"]);
      gl.disable(gl.CULL_FACE);
      gl.uniform1i(u.uMirror, 0);
      gl.uniform1f(u.uLeaf, -1);
    }
    paint(5, comp, ["ring"], [0.48, 0.24, 0.055]);
    bind(tex.dial);
    paint(6, comp, ["dial"]);
    const turn = multiply(comp, rotY(-(this.hour / 24) * Math.PI * 2));
    paint(2, turn, ["needle"], [0.46, 0.05, 0.03]);
    paint(5, comp, ["cap"], [0.48, 0.24, 0.055]);

    gl.uniform1i(u.uMode, 3);
    gl.uniform1f(u.uShells, 4);
    const sheet = (t: string, m: Float32Array, glow: [number, number, number, number] = [0, 0, 1, 0], snow = 0) => {
      gl.uniform1f(u.uSnow, snow);
      bind(tex[t]);
      gl.uniform4f(u.uGlow, ...glow);
      gl.uniformMatrix4fv(u.uModel, false, m);
      put(mesh.card, 4);
    };
    let flown = false;
    for (const { p, m } of cards) {
      if (!flown && p.z > -0.35) {
        flown = true;
        // Three crossed sheets, printed on both sides.
        gl.uniform1i(u.uBoth, 1);
        gl.uniform1f(u.uShells, 1);
        [2, 1, 0].forEach((k) => sheet("balloon", balloon(k)));
        gl.uniform1i(u.uBoth, 0);
        gl.uniform1f(u.uShells, 4);
      }
      // Snow lies on the scenery; the Christmas pieces are painted with their own.
      const bare = !this.o.noel || p.stamp !== undefined || NOEL_CUTS.includes(p.tex);
      sheet(p.tex, m, p.glow, bare ? 0 : 0.05 / p.h);
    }

    // 4. lamplight
    const shine = cards.filter(({ p }) => p.tex === "xtree");
    if (lit > 0.02 || (shine.length && L.night + this.flare > 0.02)) {
      gl.depthMask(false);
      u = use(prog.beam);
      gl.uniformMatrix4fv(u.uVP, false, this.vp);
      const quad = (kind: number, m: Float32Array, a: number, by = lit) => {
        gl.uniform1i(u.uKind, kind);
        gl.uniform1f(u.uAlpha, a * by);
        gl.uniform3f(u.uColor, 1, 0.8, 0.48);
        gl.uniformMatrix4fv(u.uModel, false, m);
        put(mesh.card);
      };
      shine.forEach(({ p, t }) => quad(1, translate(p.x, geo.pageY(p.x) - p.h * 0.25, p.z + 0.06).map((v, i) => (i === 0 || i === 5 ? p.h * 1.5 : v)) as Float32Array, (0.2 * L.night + 0.5 * this.flare * this.flare) * t, 1));
      if (house && lit > 0.02) {
        const at = translate(lamp[0], lamp[1], lamp[2] + 0.05);
        // A small lighthouse has a small halo, or it would wash the tower out.
        const k = Math.min(1, house.h);
        quad(1, chain(at, translate(0, -0.55 * k, 0), scale(1.1 * k, 1.1 * k)), 0.75 * k);
        quad(0, chain(at, rotY(-aim), rotZ(-0.32), translate(0.95, -0.42, 0), scale(1.9, 0.84)), 0.5);
        quad(0, chain(at, rotY(-aim), rotZ(-0.32), scale(-1, 1), translate(0.45, -0.2, 0), scale(0.9, 0.4)), 0.3);
      }
      gl.depthMask(true);
    }
    gl.bindVertexArray(null);
  }
}
