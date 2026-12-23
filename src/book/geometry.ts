/** Meshes for the pop-up book. The spine runs along z; x is across the spread, y is up. Vertex: position, normal, uv. */
export const HALF_W = 1.5;
export const HALF_D = 1;
const COVER = 0.03;

export interface Mesh {
  data: Float32Array;
  count: number;
}

/** Height of the open page, from the gutter (0) to the fore-edge (HALF_W). */
export function pageY(x: number) {
  const u = Math.min(1, Math.abs(x) / HALF_W);
  return COVER + 0.03 + 0.17 * (1 - Math.exp(-7 * u)) * (1 - 0.42 * u * u);
}

type V3 = [number, number, number];
class Builder {
  private out: number[] = [];
  vert(p: V3, n: V3, u: number, v: number) {
    this.out.push(...p, ...n, u, v);
  }
  quad(a: V3, b: V3, c: V3, d: V3, n: V3, uv = [0, 0, 1, 0, 1, 1, 0, 1]) {
    [0, 1, 2, 0, 2, 3].forEach((k) => this.vert([a, b, c, d][k], n, uv[k * 2], uv[k * 2 + 1]));
  }
  done(): Mesh {
    return { data: new Float32Array(this.out), count: this.out.length / 8 };
  }
}

/** One curved page surface. `side` is -1 for the left page and 1 for the right. */
export function page(side: -1 | 1): Mesh {
  const b = new Builder();
  const N = 40;
  const at = (i: number): { p: [number, number]; n: V3 } => {
    const x = (HALF_W * (i / N) ** 1.7) * side;
    const e = 0.002;
    const slope = (pageY(x + e) - pageY(x - e)) / (2 * e);
    const l = Math.hypot(slope, 1);
    return { p: [x, pageY(x)], n: i ? [-slope / l, 1 / l, 0] : [-side * 0.8, 0.6, 0] };
  };
  for (let i = 0; i < N; i++) {
    const [s, t] = [at(i), at(i + 1)];
    const u = (x: number) => 0.5 + x / (2 * HALF_W);
    const row: [V3, V3, number, number][] = [
      [[s.p[0], s.p[1], -HALF_D], s.n, u(s.p[0]), 0],
      [[t.p[0], t.p[1], -HALF_D], t.n, u(t.p[0]), 0],
      [[t.p[0], t.p[1], HALF_D], t.n, u(t.p[0]), 1],
      [[s.p[0], s.p[1], HALF_D], s.n, u(s.p[0]), 1],
    ];
    [0, 1, 2, 0, 2, 3].forEach((k) => b.vert(row[k][0], row[k][1], row[k][2], row[k][3]));
  }
  return b.done();
}

/** The visible stack of paper under a page: front, back and fore-edge. v counts the sheets. */
export function block(side: -1 | 1): Mesh {
  const b = new Builder();
  const N = 24;
  for (let i = 0; i < N; i++) {
    const x0 = side * HALF_W * (i / N) ** 1.7;
    const x1 = side * HALF_W * ((i + 1) / N) ** 1.7;
    for (const z of [HALF_D, -HALF_D])
      b.quad([x0, COVER, z], [x1, COVER, z], [x1, pageY(x1), z], [x0, pageY(x0), z], [0, 0, Math.sign(z)], [x0, 0, x1, 0, x1, 1, x0, 1]);
  }
  const x = side * HALF_W;
  b.quad([x, COVER, -HALF_D], [x, COVER, HALF_D], [x, pageY(x), HALF_D], [x, pageY(x), -HALF_D], [side, 0, 0], [0, 0, 2, 0, 2, 1, 0, 1]);
  return b.done();
}

export function box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Mesh {
  const b = new Builder();
  b.quad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 1, 0]);
  b.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]);
  b.quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1]);
  b.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0]);
  b.quad([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], [1, 0, 0]);
  return b.done();
}

export const cover = (side: -1 | 1) => (side < 0 ? box(-HALF_W - 0.07, 0, 0, COVER, -HALF_D - 0.06, HALF_D + 0.06) : box(0, HALF_W + 0.07, 0, COVER, -HALF_D - 0.06, HALF_D + 0.06));

/** An upright sheet hinged on its bottom edge. */
export function card(): Mesh {
  const b = new Builder();
  b.quad([-0.5, 0, 0], [0.5, 0, 0], [0.5, 1, 0], [-0.5, 1, 0], [0, 0, 1], [0, 1, 1, 1, 1, 0, 0, 0]);
  return b.done();
}

/** Flat sheet on the table; uv spans 0..1. */
export function ground(size: number): Mesh {
  const b = new Builder();
  b.quad([-size, 0, -size], [size, 0, -size], [size, 0, size], [-size, 0, size], [0, 1, 0]);
  return b.done();
}

/** Turn a radius/height profile around the y axis. */
export function lathe(profile: [number, number][], seg = 64): Mesh {
  const b = new Builder();
  for (let i = 0; i + 1 < profile.length; i++) {
    const [r0, y0] = profile[i];
    const [r1, y1] = profile[i + 1];
    const l = Math.hypot(r1 - r0, y1 - y0) || 1;
    const nr = (y1 - y0) / l;
    const ny = -(r1 - r0) / l;
    for (let k = 0; k < seg; k++) {
      const [a0, a1] = [(k / seg) * Math.PI * 2, ((k + 1) / seg) * Math.PI * 2];
      const P = (r: number, y: number, a: number): V3 => [Math.cos(a) * r, y, Math.sin(a) * r];
      const n = (a: number): V3 => [Math.cos(a) * nr, ny, Math.sin(a) * nr];
      const v: [V3, V3, number, number][] = [[P(r0, y0, a0), n(a0), 0, 0], [P(r0, y0, a1), n(a1), 1, 0], [P(r1, y1, a1), n(a1), 1, 1], [P(r1, y1, a0), n(a0), 0, 1]];
      [0, 1, 2, 0, 2, 3].forEach((j) => b.vert(...v[j]));
    }
  }
  return b.done();
}

/** A disc facing up, with uv covering a square texture. */
export function disc(r: number, y: number, seg = 64): Mesh {
  const b = new Builder();
  for (let k = 0; k < seg; k++) {
    const [a0, a1] = [(k / seg) * Math.PI * 2, ((k + 1) / seg) * Math.PI * 2];
    const p = (a: number, s: number): [V3, V3, number, number] => [[Math.cos(a) * r * s, y, Math.sin(a) * r * s], [0, 1, 0], 0.5 + Math.cos(a) * s * 0.5, 0.5 + Math.sin(a) * s * 0.5];
    b.vert(...p(0, 0));
    b.vert(...p(a0, 1));
    b.vert(...p(a1, 1));
  }
  return b.done();
}
