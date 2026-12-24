/**
 * Item models: little voxel models made from an item's definition, so every item looks like something without
 * any art. Set `model` and `color` when you define an item:
 *   Items.define({ id: "stone_pick", model: "pick", color: "#8a8c90" })
 * Models: "block" (the default), "stick", "ingot", "pick", "shovel", "axe". Tools get a wooden handle
 * (`handle` sets its colour). Give `voxels` to draw your own: a list of {x, y, z, color} on a 0–7 grid.
 */
import * as THREE from "three";
import { ItemModels, modelBounds, type ItemDef } from "@engine/runtime";

export type ModelVoxel = { x: number; y: number; z: number; color: string };
/** Size of one model voxel in metres (an 8-voxel tool is 0.32 m). */
export const MODEL_VOXEL = 0.04;

const HANDLE = "#7a5534";
// Tools are drawn flat (one voxel thick) on an 8 × 8 grid, like a sprite with depth. Rows are top to bottom.
const SHAPES: Record<string, string[]> = {
  stick: ["       #", "      # ", "     #  ", "    #   ", "   #    ", "  #     ", " #      ", "#       "],
  pick: [" HHHHH  ", "H    HH ", "    # H ", "   #  H ", "  #     ", " #      ", "#       ", "        "],
  shovel: ["     HH ", "    HHHH", "    HHH ", "   #H   ", "  #     ", " #      ", "#       ", "        "],
  axe: ["   HH   ", "  HHH#  ", "  HH#   ", "   #    ", "  #     ", " #      ", "#       ", "        "],
};

export function modelVoxels(def: ItemDef): ModelVoxel[] {
  if (Array.isArray(def.voxels)) return def.voxels as ModelVoxel[];
  const color = typeof def.color === "string" ? def.color : "#c9c9c9";
  const handle = typeof def.handle === "string" ? def.handle : HANDLE;
  const model = typeof def.model === "string" ? def.model : "block";
  const out: ModelVoxel[] = [];
  if (model === "ingot") {
    for (let y = 0; y < 2; y++) for (let z = 0; z < 3; z++) for (let x = 0; x < 6; x++) out.push({ x: x + 1, y, z: z + 2, color });
    return out;
  }
  const rows = SHAPES[model];
  if (!rows) {
    for (let y = 0; y < 4; y++) for (let z = 0; z < 4; z++) for (let x = 0; x < 4; x++) out.push({ x: x + 2, y, z: z + 2, color });
    return out;
  }
  rows.forEach((row, r) =>
    [...row].forEach((ch, c) => {
      if (ch === " ") return;
      out.push({ x: c, y: 7 - r, z: 3, color: ch === "H" ? color : model === "stick" ? color : handle });
    }),
  );
  return out;
}

const cache = new Map<string, THREE.BufferGeometry>();

/** A mesh of an item's model, centred on its base, `MODEL_VOXEL` per voxel. Geometry is shared per item. */
export function itemMesh(def: ItemDef): THREE.Mesh {
  // an item with a model of its own (made in Loom): that, about 0.35 m across
  const own = ItemModels.geometry(def.id);
  const model = ItemModels.get(def.id);
  if (own && model) {
    const { size } = modelBounds(model);
    const mesh = new THREE.Mesh(own, material);
    mesh.scale.setScalar(0.35 / Math.max(...size.map((n) => n * model.size), 0.01));
    mesh.name = def.id;
    return mesh;
  }
  let geo = cache.get(def.id);
  if (!geo) {
    geo = buildGeometry(modelVoxels(def));
    cache.set(def.id, geo);
  }
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = def.id;
  return mesh;
}
/** Forget built models (after changing item definitions). */
export function clearModels(): void {
  for (const g of cache.values()) g.dispose();
  cache.clear();
}

const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });

function buildGeometry(voxels: ModelVoxel[]): THREE.BufferGeometry {
  const set = new Set(voxels.map((v) => `${v.x},${v.y},${v.z}`));
  const pos: number[] = [], nrm: number[] = [], col: number[] = [], idx: number[] = [];
  const c = new THREE.Color();
  // centre on x/z, base at y = 0
  const xs = voxels.map((v) => v.x), zs = voxels.map((v) => v.z);
  const cx = (Math.min(...xs) + Math.max(...xs) + 1) / 2, cz = (Math.min(...zs) + Math.max(...zs) + 1) / 2;
  const y0 = Math.min(...voxels.map((v) => v.y));
  for (const v of voxels) {
    c.set(v.color);
    for (let d = 0; d < 3; d++) for (const s of [1, -1]) {
      const n = [0, 0, 0];
      n[d] = s;
      if (set.has(`${v.x + n[0]},${v.y + n[1]},${v.z + n[2]}`)) continue;
      const u = (d + 1) % 3, w = (d + 2) % 3;
      const order = s > 0 ? [[0, 0], [1, 0], [1, 1], [0, 1]] : [[0, 0], [0, 1], [1, 1], [1, 0]];
      const base = pos.length / 3;
      const shade = d === 1 ? (s > 0 ? 1 : 0.6) : 0.82;
      for (const [a, b] of order) {
        const p = [v.x, v.y, v.z];
        p[d] += s > 0 ? 1 : 0;
        p[u] += a;
        p[w] += b;
        pos.push((p[0] - cx) * MODEL_VOXEL, (p[1] - y0) * MODEL_VOXEL, (p[2] - cz) * MODEL_VOXEL);
        nrm.push(n[0], n[1], n[2]);
        col.push(c.r * shade, c.g * shade, c.b * shade);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}
