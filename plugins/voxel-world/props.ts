/**
 * Moving parts of generated structures, drawn as ordinary objects (not voxels) so they can move: a windmill's sails
 * turn on their axle. Built from boxes in the blocky style of the world, coloured like the structure's materials.
 */
import * as THREE from "three";
import { VOXEL } from "./grid";
import type { Prop } from "./structures";

type Box = [number, number, number, number, number, number, THREE.Color]; // x0 y0 z0 x1 y1 z1 colour (metres)

/** One mesh from a list of boxes (each face shaded a little by its direction, like the voxels). */
export function boxesGeometry(boxes: Box[]): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [];
  const faces: { n: [number, number, number]; c: number[][]; shade: number }[] = [
    { n: [1, 0, 0], c: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], shade: 0.85 },
    { n: [-1, 0, 0], c: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]], shade: 0.85 },
    { n: [0, 1, 0], c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], shade: 1 },
    { n: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], shade: 0.6 },
    { n: [0, 0, 1], c: [[1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]], shade: 0.75 },
    { n: [0, 0, -1], c: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]], shade: 0.75 },
  ];
  for (const [x0, y0, z0, x1, y1, z1, colour] of boxes)
    for (const f of faces) {
      const base = pos.length / 3;
      for (const [a, b, c] of f.c) {
        pos.push(a ? x1 : x0, b ? y1 : y0, c ? z1 : z0);
        nor.push(...f.n);
        col.push(colour.r * f.shade, colour.g * f.shade, colour.b * f.shade);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

/**
 * A windmill's sails: four arms with lattice sails, turning about the axle. Returns the whole thing (placed and
 * facing the right way) and the part that spins (turn its rotation.z).
 */
export function windmillSails(p: Prop, frameColor: string, clothColor: string, material: THREE.Material): { root: THREE.Group; spinner: THREE.Object3D } {
  const frame = new THREE.Color(frameColor), cloth = new THREE.Color(clothColor);
  const R = p.radius, t = 0.18; // arm thickness
  const boxes: Box[] = [[-0.35, -0.35, -0.3, 0.35, 0.35, 0.3, frame]]; // the hub
  for (let arm = 0; arm < 4; arm++) {
    const list: [number, number, number, number, THREE.Color, number][] = []; // along0 along1 side0 side1 colour depth
    list.push([0.3, R, -t / 2, t / 2, frame, 0.12]); // the arm
    // the sail: cloth panels on one side, held by a lattice of cross bars
    list.push([1.6, R - 0.2, t / 2, t / 2 + 1.5, cloth, 0.05]);
    for (let a = 1.6; a <= R - 0.2; a += 1.1) list.push([a, a + t, t / 2, t / 2 + 1.6, frame, 0.09]);
    list.push([1.6, R - 0.2, t / 2 + 1.5, t / 2 + 1.65, frame, 0.09]); // the sail's outer edge
    for (const [a0, a1, s0, s1, c, dz] of list) {
      // arm 0 points up (+y) with the sail to +x; the others are turned by 90° each
      const pts = [
        [s0, a0],
        [s1, a1],
      ].map(([sx, ay]) => {
        const ang = (arm * Math.PI) / 2;
        return [sx * Math.cos(ang) - ay * Math.sin(ang), sx * Math.sin(ang) + ay * Math.cos(ang)];
      });
      boxes.push([Math.min(pts[0][0], pts[1][0]), Math.min(pts[0][1], pts[1][1]), -dz, Math.max(pts[0][0], pts[1][0]), Math.max(pts[0][1], pts[1][1]), dz, c]);
    }
  }
  const mesh = new THREE.Mesh(boxesGeometry(boxes), material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const spinner = new THREE.Group();
  spinner.add(mesh);
  const root = new THREE.Group();
  root.name = "windmill sails";
  root.add(spinner);
  root.position.set(p.x * VOXEL, p.y * VOXEL, p.z * VOXEL);
  // the sails face out along the windmill's front: facing 0 = -z, 1 = +x, 2 = +z, 3 = -x
  root.rotation.y = [Math.PI, Math.PI / 2, 0, -Math.PI / 2][p.facing] ?? 0;
  return { root, spinner };
}
