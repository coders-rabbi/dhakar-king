// Havok ফিজিক্স জগৎ। scene.render() নিজে step করে না, step() ডাকলে চলে
import HavokPhysics from "@babylonjs/havok";
import { HavokPlugin } from "@babylonjs/core/Physics/v2/Plugins/havokPlugin";
import { PhysicsMotionType } from "@babylonjs/core/Physics/v2/IPhysicsEnginePlugin";
import { PhysicsBody } from "@babylonjs/core/Physics/v2/physicsBody";
import { PhysicsShapeBox, PhysicsShapeMesh } from "@babylonjs/core/Physics/v2/physicsShape";
import type { PhysicsEngine } from "@babylonjs/core/Physics/v2/physicsEngine";
import "@babylonjs/core/Physics/joinedPhysicsEngineComponent"; // scene.enablePhysics
import "@babylonjs/core/Physics/v2/physicsEngineComponent";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Mesh as MeshClass, type Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { scene } from "./scene";

// এই membership-এর shape-এ ray (ক্যামেরা, পুলিশের দৃষ্টি) লাগে না
export const NOT_SEEN_BY_RAYS = 2;

export async function initPhysics() {
  const havok = await HavokPhysics();
  scene.enablePhysics(new Vector3(0, -9.81, 0), new HavokPlugin(true, havok));
  scene.physicsEnabled = false;
}

export const step = (h: number) => (scene.getPhysicsEngine() as PhysicsEngine)._step(h);

// অনড় বাক্স (মাটি, বিল্ডিং, সীমানা)
export function staticBox(w: number, h: number, d: number, x: number, y: number, z: number) {
  const node = new TransformNode("static", scene);
  node.position.set(x, y, z);
  const body = new PhysicsBody(node, PhysicsMotionType.STATIC, false, scene);
  const shape = new PhysicsShapeBox(Vector3.Zero(), Quaternion.Identity(), new Vector3(w, h, d), scene);
  shape.material = { friction: 0, restitution: 0.1 };
  body.shape = shape;
  return () => {
    body.dispose();
    shape.dispose();
    node.dispose();
  };
}

// অনড় ত্রিভুজ mesh (বিল্ডিংয়ের দেয়াল)
export function staticMesh(mesh: Mesh) {
  const body = new PhysicsBody(mesh, PhysicsMotionType.STATIC, false, scene);
  const shape = new PhysicsShapeMesh(mesh, scene);
  shape.material = { friction: 0, restitution: 0.1 };
  body.shape = shape;
  return () => {
    body.dispose();
    shape.dispose();
    mesh.dispose();
  };
}

// অনেকগুলো একই মাপের খাড়া খুঁটি (গাছ, বিদ্যুতের খুঁটি) এক অনড় mesh-এ: প্রতিটার আলাদা body বানানো ধীর
export function staticPosts(points: { x: number; z: number }[], w: number, h: number) {
  if (!points.length) return () => {};
  const pos: number[] = [], idx: number[] = [], r = w / 2;
  for (const p of points) {
    const n = pos.length / 3;
    for (const y of [0, h]) for (const [dx, dz] of [[-r, -r], [r, -r], [r, r], [-r, r]]) pos.push(p.x + dx, y, p.z + dz);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      idx.push(n + i, n + j, n + 4 + j, n + i, n + 4 + j, n + 4 + i);
    }
    idx.push(n + 4, n + 5, n + 6, n + 4, n + 6, n + 7);
  }
  const mesh = new MeshClass("postsCollider", scene);
  const data = new VertexData();
  data.positions = pos;
  data.indices = idx;
  data.applyToMesh(mesh);
  mesh.isVisible = false;
  mesh.isPickable = false;
  mesh.freezeWorldMatrix();
  return staticMesh(mesh);
}

// from থেকে to-এর পথে প্রথম বাধার বিন্দু, না থাকলে null
export function firstHit(from: Vector3, to: Vector3) {
  const r = (scene.getPhysicsEngine() as PhysicsEngine).raycast(from, to, { collideWith: 1 });
  return r.hasHit ? r.hitPointWorld : null;
}
