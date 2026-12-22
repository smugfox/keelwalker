import {
  BufferAttribute, BufferGeometry, Color, CylinderGeometry, Euler, Matrix4, Quaternion, SphereGeometry,
  TorusGeometry, Vector3,
} from 'three';

export type P2 = readonly [number, number];

/** Where a shape goes in the current frame. Angles in radians, applied in YXZ order. */
export interface Place {
  x?: number;
  y?: number;
  z?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  sx?: number;
  sy?: number;
  sz?: number;
}

/** One cross-section of a loft, in the XY plane at `z`. Every ring of a loft has the same count. */
export interface Ring {
  z: number;
  pts: readonly P2[];
}

const UP = new Vector3(0, 1, 0);
const key = (x: number, y: number, z: number): string =>
  `${Math.round(x * 2000)},${Math.round(y * 2000)},${Math.round(z * 2000)}`;

/**
 * Builds one merged, non-indexed geometry out of simple shapes, with a color per vertex. Everything
 * here runs once at load. Nothing in it is meant for per-frame code.
 */
export class Kit {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  private readonly paint = new Color(0xffffff);
  private readonly stack: Matrix4[] = [];
  private frame = new Matrix4();
  private seed = 7;
  private readonly a = new Vector3();
  private readonly b = new Vector3();
  private readonly c = new Vector3();
  private readonly shade = new Color();

  /** Faces meeting at less than this many degrees are smoothed together. 0 keeps every face flat. */
  crease = 0;
  /** Each shape's color is scaled by up to this much either way, so plates read as separate pieces. */
  vary = 0;

  get triangles(): number {
    return this.pos.length / 9;
  }

  tint(hex: number): this {
    this.paint.setHex(hex);
    return this;
  }

  random(): number {
    this.seed = (this.seed * 48271) % 2147483647;
    return this.seed / 2147483647;
  }

  push(place: Place): this {
    this.stack.push(this.frame);
    this.frame = this.frame.clone().multiply(matrixOf(place));
    return this;
  }

  pop(): this {
    this.frame = this.stack.pop() ?? new Matrix4();
    return this;
  }

  box(w: number, h: number, d: number, place: Place = {}): this {
    const x = w / 2;
    const y = h / 2;
    const z = d / 2;
    const ring: P2[] = [[-x, -y], [x, -y], [x, y], [-x, y]];
    return this.loft([{ z: -z, pts: ring }, { z, pts: ring }], undefined, place);
  }

  /** A box whose top face is scaled by `top` in X and Z. */
  taper(w: number, h: number, d: number, topX: number, topZ: number, place: Place = {}): this {
    const x = w / 2;
    const z = d / 2;
    return this.push(place).push({ rx: -Math.PI / 2 }).loft([
      { z: -h / 2, pts: [[-x, -z], [x, -z], [x, z], [-x, z]] },
      { z: h / 2, pts: [[-x * topX, -z * topZ], [x * topX, -z * topZ], [x * topX, z * topZ], [-x * topX, z * topZ]] },
    ]).pop().pop();
  }

  /** Along Y. `top` and `bottom` are radii. */
  cyl(top: number, bottom: number, h: number, place: Place = {}, seg = 12, crease = 50): this {
    return this.solid(new CylinderGeometry(top, bottom, h, seg, 1), place, crease);
  }

  ball(r: number, place: Place = {}, seg = 10, crease = 80): this {
    return this.solid(new SphereGeometry(r, seg, Math.max(4, Math.round(seg * 0.6))), place, crease);
  }

  /** A ring lying in the XY plane. */
  torus(radius: number, tube: number, place: Place = {}, seg = 14, tubeSeg = 6): this {
    return this.solid(new TorusGeometry(radius, tube, tubeSeg, seg), place, 80);
  }

  /** A round bar from one point to another. */
  strut(from: readonly [number, number, number], to: readonly [number, number, number], r: number, seg = 6): this {
    const [m, length] = between(from, to);
    this.stack.push(this.frame);
    this.frame = this.frame.clone().multiply(m);
    this.cyl(r, r, length, {}, seg);
    return this.pop();
  }

  /** A square bar from one point to another. */
  beam(from: readonly [number, number, number], to: readonly [number, number, number], w: number, d = w): this {
    const [m, length] = between(from, to);
    this.stack.push(this.frame);
    this.frame = this.frame.clone().multiply(m);
    this.box(w, length, d);
    return this.pop();
  }

  /** A flat outline in the XY plane, given depth along Z and centered on it. */
  prism(profile: readonly P2[], depth: number, place: Place = {}): this {
    return this.loft([{ z: -depth / 2, pts: profile }, { z: depth / 2, pts: profile }], undefined, place);
  }

  /**
   * Skins a row of closed rings and caps both ends. `colors` gives one color per ring edge, edge j
   * running from point j to point j + 1. Faces are turned outward from the middle of the rings.
   */
  loft(rings: readonly Ring[], colors?: readonly number[], place: Place = {}, caps = true): this {
    const start = this.pos.length;
    const scale = this.scale();
    this.stack.push(this.frame);
    this.frame = this.frame.clone().multiply(matrixOf(place));
    const centers = rings.map((r) => {
      let x = 0;
      let y = 0;
      for (const p of r.pts) {
        x += p[0];
        y += p[1];
      }
      return new Vector3(x / r.pts.length, y / r.pts.length, r.z);
    });
    const mid = new Vector3();
    const edgeColor = new Color();
    for (let i = 0; i + 1 < rings.length; i++) {
      const r0 = rings[i] as Ring;
      const r1 = rings[i + 1] as Ring;
      mid.addVectors(centers[i] as Vector3, centers[i + 1] as Vector3).multiplyScalar(0.5);
      const n = r0.pts.length;
      for (let j = 0; j < n; j++) {
        const k = (j + 1) % n;
        const p00 = r0.pts[j] as P2;
        const p01 = r0.pts[k] as P2;
        const p10 = r1.pts[j] as P2;
        const p11 = r1.pts[k] as P2;
        const hex = colors?.[j];
        const color = hex === undefined ? this.paint : edgeColor.setHex(hex);
        this.quad(
          [p00[0], p00[1], r0.z], [p01[0], p01[1], r0.z], [p11[0], p11[1], r1.z], [p10[0], p10[1], r1.z],
          mid, color, scale,
        );
      }
    }
    if (caps) {
      for (const end of [0, rings.length - 1]) {
        const ring = rings[end] as Ring;
        const center = centers[end] as Vector3;
        const other = centers[end === 0 ? 1 : rings.length - 2] as Vector3;
        const n = ring.pts.length;
        for (let j = 0; j < n; j++) {
          const p = ring.pts[j] as P2;
          const q = ring.pts[(j + 1) % n] as P2;
          this.tri([center.x, center.y, ring.z], [p[0], p[1], ring.z], [q[0], q[1], ring.z], other, this.paint, scale);
        }
      }
    }
    this.pop();
    this.finish(start, this.crease);
    return this;
  }

  /** Any Three.js geometry. It is copied, and the original disposed. */
  solid(geometry: BufferGeometry, place: Place = {}, crease = this.crease): this {
    const start = this.pos.length;
    const scale = this.scale();
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    const at = flat.getAttribute('position');
    const m = this.frame.clone().multiply(matrixOf(place));
    const flip = m.determinant() < 0;
    const v = [new Vector3(), new Vector3(), new Vector3()] as const;
    for (let i = 0; i + 2 < at.count; i += 3) {
      for (let k = 0; k < 3; k++) v[k as 0 | 1 | 2].fromBufferAttribute(at, i + k).applyMatrix4(m);
      const order = flip ? [0, 2, 1] : [0, 1, 2];
      // Cylinder caps and sphere poles carry zero-area triangles.
      this.a.subVectors(v[1], v[0]).cross(this.b.subVectors(v[2], v[0]));
      if (this.a.lengthSq() < 1e-12) continue;
      for (const k of order) {
        const p = v[k as 0 | 1 | 2];
        this.pos.push(p.x, p.y, p.z);
        this.col.push(this.paint.r * scale, this.paint.g * scale, this.paint.b * scale);
      }
    }
    if (flat !== geometry) flat.dispose();
    geometry.dispose();
    this.finish(start, crease);
    return this;
  }

  /** Changes the color of everything added so far, vertex by vertex. `normal` is unit length. */
  wash(change: (position: Vector3, normal: Vector3, color: Color) => void): this {
    const { a, b, shade } = this;
    for (let i = 0; i < this.pos.length; i += 3) {
      a.set(this.pos[i] ?? 0, this.pos[i + 1] ?? 0, this.pos[i + 2] ?? 0);
      b.set(this.nor[i] ?? 0, this.nor[i + 1] ?? 0, this.nor[i + 2] ?? 0);
      shade.setRGB(this.col[i] ?? 0, this.col[i + 1] ?? 0, this.col[i + 2] ?? 0);
      change(a, b, shade);
      this.col[i] = shade.r;
      this.col[i + 1] = shade.g;
      this.col[i + 2] = shade.b;
    }
    return this;
  }

  /** `uvScale` is texture repeats per meter, projected along each face's main axis. */
  build(uvScale = 0): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3));
    if (uvScale > 0) {
      const uv = new Float32Array((this.pos.length / 3) * 2);
      for (let i = 0, j = 0; i < this.pos.length; i += 3, j += 2) {
        const x = this.pos[i] ?? 0;
        const y = this.pos[i + 1] ?? 0;
        const z = this.pos[i + 2] ?? 0;
        const nx = Math.abs(this.nor[i] ?? 0);
        const ny = Math.abs(this.nor[i + 1] ?? 0);
        const nz = Math.abs(this.nor[i + 2] ?? 0);
        if (ny >= nx && ny >= nz) {
          uv[j] = x * uvScale;
          uv[j + 1] = z * uvScale;
        } else if (nx >= nz) {
          uv[j] = z * uvScale;
          uv[j + 1] = y * uvScale;
        } else {
          uv[j] = x * uvScale;
          uv[j + 1] = y * uvScale;
        }
      }
      geometry.setAttribute('uv', new BufferAttribute(uv, 2));
    }
    geometry.computeBoundingSphere();
    return geometry;
  }

  private scale(): number {
    return this.vary > 0 ? 1 + (this.random() * 2 - 1) * this.vary : 1;
  }

  private quad(
    p0: readonly number[], p1: readonly number[], p2: readonly number[], p3: readonly number[],
    inside: Vector3, color: Color, scale: number,
  ): void {
    this.tri(p0, p1, p2, inside, color, scale);
    this.tri(p0, p2, p3, inside, color, scale);
  }

  /** Wound so that it faces away from `inside`, a point in the current frame. */
  private tri(
    p0: readonly number[], p1: readonly number[], p2: readonly number[], inside: Vector3, color: Color, scale: number,
  ): void {
    const { a, b, c } = this;
    a.set(p0[0] ?? 0, p0[1] ?? 0, p0[2] ?? 0);
    b.set(p1[0] ?? 0, p1[1] ?? 0, p1[2] ?? 0);
    c.set(p2[0] ?? 0, p2[1] ?? 0, p2[2] ?? 0);
    const ux = b.x - a.x;
    const uy = b.y - a.y;
    const uz = b.z - a.z;
    const vx = c.x - a.x;
    const vy = c.y - a.y;
    const vz = c.z - a.z;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    if (nx * nx + ny * ny + nz * nz < 1e-12) return;
    const out =
      nx * ((a.x + b.x + c.x) / 3 - inside.x) + ny * ((a.y + b.y + c.y) / 3 - inside.y) + nz * ((a.z + b.z + c.z) / 3 - inside.z);
    const mirrored = this.frame.determinant() < 0;
    a.applyMatrix4(this.frame);
    b.applyMatrix4(this.frame);
    c.applyMatrix4(this.frame);
    const swap = out < 0 !== mirrored;
    const second = swap ? c : b;
    const third = swap ? b : c;
    this.pos.push(a.x, a.y, a.z, second.x, second.y, second.z, third.x, third.y, third.z);
    for (let k = 0; k < 3; k++) this.col.push(color.r * scale, color.g * scale, color.b * scale);
  }

  /** Normals for the triangles from `start` on. */
  private finish(start: number, crease: number): void {
    const count = (this.pos.length - start) / 9;
    const face = new Float32Array(count * 3);
    const { a, b, c } = this;
    for (let t = 0; t < count; t++) {
      const i = start + t * 9;
      a.set(this.pos[i] ?? 0, this.pos[i + 1] ?? 0, this.pos[i + 2] ?? 0);
      b.set(this.pos[i + 3] ?? 0, this.pos[i + 4] ?? 0, this.pos[i + 5] ?? 0);
      c.set(this.pos[i + 6] ?? 0, this.pos[i + 7] ?? 0, this.pos[i + 8] ?? 0);
      b.sub(a);
      c.sub(a);
      b.cross(c).normalize();
      face[t * 3] = b.x;
      face[t * 3 + 1] = b.y;
      face[t * 3 + 2] = b.z;
    }
    if (crease <= 0) {
      for (let t = 0; t < count; t++) {
        for (let k = 0; k < 3; k++) this.nor.push(face[t * 3] ?? 0, face[t * 3 + 1] ?? 0, face[t * 3 + 2] ?? 0);
      }
      return;
    }
    const shared = new Map<string, number[]>();
    for (let t = 0; t < count; t++) {
      for (let k = 0; k < 3; k++) {
        const i = start + t * 9 + k * 3;
        const id = key(this.pos[i] ?? 0, this.pos[i + 1] ?? 0, this.pos[i + 2] ?? 0);
        const list = shared.get(id);
        if (list) list.push(t);
        else shared.set(id, [t]);
      }
    }
    const limit = Math.cos((crease * Math.PI) / 180);
    for (let t = 0; t < count; t++) {
      const fx = face[t * 3] ?? 0;
      const fy = face[t * 3 + 1] ?? 0;
      const fz = face[t * 3 + 2] ?? 0;
      for (let k = 0; k < 3; k++) {
        const i = start + t * 9 + k * 3;
        const list = shared.get(key(this.pos[i] ?? 0, this.pos[i + 1] ?? 0, this.pos[i + 2] ?? 0)) ?? [];
        let x = 0;
        let y = 0;
        let z = 0;
        for (const o of list) {
          const ox = face[o * 3] ?? 0;
          const oy = face[o * 3 + 1] ?? 0;
          const oz = face[o * 3 + 2] ?? 0;
          if (ox * fx + oy * fy + oz * fz < limit) continue;
          x += ox;
          y += oy;
          z += oz;
        }
        const length = Math.hypot(x, y, z) || 1;
        this.nor.push(x / length, y / length, z / length);
      }
    }
  }
}

const matrixOf = (p: Place): Matrix4 =>
  new Matrix4().compose(
    new Vector3(p.x ?? 0, p.y ?? 0, p.z ?? 0),
    new Quaternion().setFromEuler(new Euler(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0, 'YXZ')),
    new Vector3(p.sx ?? 1, p.sy ?? 1, p.sz ?? 1),
  );

/** A frame at the middle of two points with Y along the line between them, and the distance. */
const between = (
  from: readonly [number, number, number], to: readonly [number, number, number],
): [Matrix4, number] => {
  const a = new Vector3(...from);
  const b = new Vector3(...to);
  const along = b.clone().sub(a);
  const length = along.length();
  const turn = new Quaternion().setFromUnitVectors(UP, along.divideScalar(length || 1));
  return [new Matrix4().compose(a.add(b).multiplyScalar(0.5), turn, new Vector3(1, 1, 1)), length];
};

/**
 * The same shape pushed out along its normals, to be drawn with back faces only as an outline.
 * Normals are averaged per position, so the shell stays closed at hard edges.
 */
export const outlineOf = (geometry: BufferGeometry, thickness: number): BufferGeometry => {
  const at = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const sums = new Map<string, Vector3>();
  const p = new Vector3();
  const n = new Vector3();
  for (let i = 0; i < at.count; i++) {
    p.fromBufferAttribute(at, i);
    n.fromBufferAttribute(normal, i);
    const id = key(p.x, p.y, p.z);
    const sum = sums.get(id);
    if (sum) sum.add(n);
    else sums.set(id, n.clone());
  }
  const out = new Float32Array(at.count * 3);
  for (let i = 0; i < at.count; i++) {
    p.fromBufferAttribute(at, i);
    const sum = sums.get(key(p.x, p.y, p.z));
    if (sum) p.addScaledVector(n.copy(sum).normalize(), thickness);
    out[i * 3] = p.x;
    out[i * 3 + 1] = p.y;
    out[i * 3 + 2] = p.z;
  }
  const shell = new BufferGeometry();
  shell.setAttribute('position', new BufferAttribute(out, 3));
  shell.computeBoundingSphere();
  return shell;
};
