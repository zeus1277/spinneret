/** Turning a Loom model into three.js objects (for drawing) and into a .glb file (for scenes). */
import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { evaluate } from "./mesh";
import * as V from "./voxels";
import { decode, type Texture } from "./texture";
import type { LoomDoc, LoomObject } from "./session";

export function materialsOf(doc: LoomDoc): THREE.MeshStandardMaterial[] {
  return doc.materials.map((m) => new THREE.MeshStandardMaterial({ name: m.name, color: m.color, roughness: m.roughness, metalness: m.metalness }));
}

/** One object's triangles as a BufferGeometry, with a group per material (voxels: one group, a colour per vertex). */
export function geometryOf(o: LoomObject): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  if (o.voxels) {
    const e = V.evaluate(o.voxels);
    g.setAttribute("position", new THREE.Float32BufferAttribute(e.positions, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(e.normals, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(e.colors, 3));
    g.setIndex(e.indices);
    g.addGroup(0, e.indices.length, 0);
    return g;
  }
  const e = evaluate(o);
  g.setAttribute("position", new THREE.Float32BufferAttribute(e.positions, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(e.normals, 3));
  if (e.uvs) g.setAttribute("uv", new THREE.Float32BufferAttribute(e.uvs, 2));
  g.setIndex(e.indices);
  for (const gr of e.groups) g.addGroup(gr.start, gr.count, gr.material);
  return g;
}

/** Copy the painting into its three.js texture again (after a brush stroke moved on). */
export function refreshTexture(tex: THREE.DataTexture, t: Texture) {
  const data = tex.image.data as Uint8Array, row = t.w * 4;
  for (let y = 0; y < t.h; y++) data.set(t.data.subarray((t.h - 1 - y) * row, (t.h - y) * row), y * row);
  tex.needsUpdate = true;
}

/** A painted texture as a three.js texture (its rows turned over: three.js and glTF start at the bottom-left of v). */
export function textureOf(o: LoomObject, live?: Texture | null): THREE.DataTexture | null {
  if (!o.texture) return null;
  const t = live ?? decode(o.texture);
  const tex = new THREE.DataTexture(new Uint8Array(t.data.length), t.w, t.h, THREE.RGBAFormat);
  refreshTexture(tex, t);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * The materials one object draws with: its colours from the palette (voxels), its painted texture, or the model's
 * materials. `live` is the texture being painted right now (it's only written into the object when a stroke ends).
 */
export function materialsFor(doc: LoomDoc, o: LoomObject, shared = materialsOf(doc), live?: Texture | null): THREE.MeshStandardMaterial[] {
  if (o.voxels) return [new THREE.MeshStandardMaterial({ name: `${o.name} colours`, color: "#ffffff", vertexColors: true, roughness: 0.85, metalness: 0 })];
  const map = o.texture && o.mesh.faces.every((f) => f.uv) ? textureOf(o, live) : null;
  if (!map) return shared;
  return shared.map((m) => {
    const c = m.clone();
    c.name = `${o.name} ${m.name}`;
    c.color.set("#ffffff");
    c.map = map;
    return c;
  });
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
    const mesh = new THREE.Mesh(geometryOf(o), materialsFor(doc, o, mats));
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
