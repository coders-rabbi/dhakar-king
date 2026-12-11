// অনেক ছোট-বড় অংশ সরাসরি এক mesh-এ লেখা (এক material = এক mesh): ভায়াডাক্ট ও মেট্রো স্টেশন (metro.ts, metroStation.ts)
// UV মিটারে (লাইন বরাবর, আড়াআড়ি); টেক্সচারের uScale/vScale = ১ / টেক্সচার কত মিটার
import type { Material } from "@babylonjs/core/Materials/material";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { scene } from "./scene";

export type V = [number, number, number];
// লাইনের একটা বিন্দু: (nx, nz) = পাশের দিক (বাঁকে দুই টুকরোর মাঝামাঝি, তাই জোড়ায় ফাঁক থাকে না); s = লাইনের শুরু থেকে মিটার
export type Ring = { x: number; z: number; nx: number; nz: number; s: number };
export type Section = [number, number][]; // (পাশে, উঁচু) বিন্দু, ঘুরে বন্ধ

const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

export class Solid {
  private pos: number[] = [];
  private normals: number[] = [];
  private uvs: number[] = [];
  private indices: number[] = [];

  // কোণ ঘুরে (তিন বা চারটা), out = বাইরের দিক; মুখ কোন দিকে হবে নিজে ঠিক করে
  face(points: V[], out: V, uv?: [number, number][]) {
    const [a, b, c] = points, p = sub(a, b), q = sub(c, b);
    const front = (p[1] * q[2] - p[2] * q[1]) * out[0] + (p[2] * q[0] - p[0] * q[2]) * out[1] + (p[0] * q[1] - p[1] * q[0]) * out[2];
    const len = Math.hypot(...out) || 1, base = this.pos.length / 3;
    points.forEach((v, i) => {
      this.pos.push(...v);
      this.normals.push(out[0] / len, out[1] / len, out[2] / len);
      this.uvs.push(...(uv?.[i] ?? [0, 0]));
    });
    for (let i = 1; i < points.length - 1; i++) {
      if (front >= 0) this.indices.push(base, base + i, base + i + 1);
      else this.indices.push(base, base + i + 1, base + i);
    }
  }

  // rings বরাবর section টেনে লম্বা অংশ; caps = দুই মাথা বন্ধ (শুধু উত্তল আকৃতিতে)
  prism(section: Section, rings: Ring[], caps = false) {
    let area = 0;
    section.forEach(([u, y], i) => {
      const [u2, y2] = section[(i + 1) % section.length];
      area += u * y2 - u2 * y;
    });
    const turn = area > 0 ? 1 : -1;
    const at = (r: Ring, [u, y]: [number, number]): V => [r.x + r.nx * u, y, r.z + r.nz * u];
    let around = 0;
    section.forEach((a, i) => {
      const b = section[(i + 1) % section.length], edge = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const ou = (b[1] - a[1]) * turn, oy = -(b[0] - a[0]) * turn;
      for (let k = 0; k + 1 < rings.length; k++) {
        const r = rings[k], t = rings[k + 1];
        this.face([at(r, a), at(r, b), at(t, b), at(t, a)], [r.nx * ou, oy, r.nz * ou],
          [[r.s, around], [r.s, around + edge], [t.s, around + edge], [t.s, around]]);
      }
      around += edge;
    });
    if (!caps) return;
    for (const [r, o, way] of [[rings[0], rings[1], 1], [rings[rings.length - 1], rings[rings.length - 2], 1]] as const) {
      const out: V = [(r.x - o.x) * way, 0, (r.z - o.z) * way];
      this.face(section.map(p => at(r, p)), out, section.map(([u, y]) => [u, y]));
    }
  }

  // বাক্স: মাঝ (x, y, z); (dx, dz) = লম্বা দিক; w = আড়াআড়ি, h = উঁচু, len = লম্বা
  box(x: number, y: number, z: number, dx: number, dz: number, w: number, h: number, len: number) {
    const corner = (i: number, j: number, k: number): V => [x - dz * (w / 2) * i + dx * (len / 2) * k, y + (h / 2) * j, z + dx * (w / 2) * i + dz * (len / 2) * k];
    for (const s of [-1, 1]) {
      this.face([corner(s, -1, -1), corner(s, 1, -1), corner(s, 1, 1), corner(s, -1, 1)], [-dz * s, 0, dx * s],
        [[-len / 2, -h / 2], [-len / 2, h / 2], [len / 2, h / 2], [len / 2, -h / 2]]);
      this.face([corner(-1, s, -1), corner(1, s, -1), corner(1, s, 1), corner(-1, s, 1)], [0, s, 0],
        [[-len / 2, -w / 2], [-len / 2, w / 2], [len / 2, w / 2], [len / 2, -w / 2]]);
      this.face([corner(-1, -1, s), corner(1, -1, s), corner(1, 1, s), corner(-1, 1, s)], [dx * s, 0, dz * s],
        [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]);
    }
  }

  // দুই বিন্দুর মধ্যে সরু দণ্ড (খাড়া, কাত যেকোনো দিকে); (fx, fz) = দণ্ডের তলের আড়াআড়ি অনুভূমিক দিক
  bar(a: V, b: V, thick: number, fx: number, fz: number) {
    const d = sub(b, a), len = Math.hypot(...d) || 1;
    // দণ্ডের গায়ে দুই লম্ব দিক: (fx, 0, fz) আর দুটোরই লম্ব
    const side: V = [fx, 0, fz];
    const up: V = [(d[1] * fz) / len, (d[2] * fx - d[0] * fz) / len, (-d[1] * fx) / len];
    const t = thick / 2;
    const at = (p: V, i: number, j: number): V => [p[0] + side[0] * t * i + up[0] * t * j, p[1] + up[1] * t * j, p[2] + side[2] * t * i + up[2] * t * j];
    for (const s of [-1, 1]) {
      this.face([at(a, s, -1), at(a, s, 1), at(b, s, 1), at(b, s, -1)], [side[0] * s, 0, side[2] * s]);
      this.face([at(a, -1, s), at(a, 1, s), at(b, 1, s), at(b, -1, s)], [up[0] * s, up[1] * s, up[2] * s]);
    }
  }

  mesh(name: string, material: Material): Mesh | null {
    if (!this.indices.length) return null;
    const m = new Mesh(name, scene), data = new VertexData();
    data.positions = this.pos;
    data.normals = this.normals;
    data.uvs = this.uvs;
    data.indices = this.indices;
    data.applyToMesh(m);
    m.material = material;
    m.freezeWorldMatrix();
    return m;
  }
}
