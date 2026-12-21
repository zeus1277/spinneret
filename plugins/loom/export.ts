/** Turning a Loom model into three.js objects (for drawing) and into a .glb file (for scenes). */
import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { evaluate } from "./mesh";
import type { LoomDoc, LoomObject } from "./session";

export function materialsOf(doc: LoomDoc): THREE.MeshStandardMaterial[] {
  return doc.materials.map((m) => new THREE.MeshStandardMaterial({ name: m.name, color: m.color, roughness: m.roughness, metalness: m.metalness }));
}

/** One object's triangles as a BufferGeometry, with a group per material. */
export function geometryOf(o: LoomObject): THREE.BufferGeometry {
  const e = evaluate(o);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(e.positions, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(e.normals, 3));
  g.setIndex(e.indices);
  for (const gr of e.groups) g.addGroup(gr.start, gr.count, gr.material);
  return g;
}

export function applyTransform(target: THREE.Object3D, o: LoomObject) {
  target.position.set(...o.position);
  target.rotation.set(...(o.rotation.map((d) => (d * Math.PI) / 180) as [number, number, number]));
  target.scale.set(...o.scale);
}

/** The whole model as a group of meshes (one per object), sharing the given materials. */
export function toGroup(doc: LoomDoc, mats = materialsOf(doc)): THREE.Group {
  const group = new THREE.Group();
  for (const o of doc.objects) {
    const mesh = new THREE.Mesh(geometryOf(o), mats);
    mesh.name = o.name;
    applyTransform(mesh, o);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

/** The model as a binary glTF (.glb), ready for a ModelInstance3D. */
export async function exportGLB(doc: LoomDoc): Promise<Uint8Array> {
  const scene = new THREE.Scene();
  scene.add(toGroup(doc));
  const out = await new GLTFExporter().parseAsync(scene, { binary: true });
  return new Uint8Array(out as ArrayBuffer);
}
