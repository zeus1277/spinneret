/**
 * Leaves that drift down from the trees around the player: little flat squares that flutter, tumble, blow with the
 * wind, land on the ground and fade. They're only for looks (one instanced mesh, cheap however many there are).
 *
 * The trees aren't known up front, so it looks for leaves near the player a few columns at a time: a leaf block with
 * open air under it becomes a spot leaves can fall from.
 */
import * as THREE from "three";

const MAX = 160;
const SPOTS = 48;

type Leaf = { pos: THREE.Vector3; vel: THREE.Vector3; spin: THREE.Vector3; rot: THREE.Euler; phase: number; life: number; max: number; landed: number; size: number; color: THREE.Color };
type Spot = { x: number; y: number; z: number; m: number; age: number };

/** What the leaves need to know about the world (voxel coordinates; a voxel is `voxel` metres). */
export type LeafWorld = {
  voxel: number;
  get(x: number, y: number, z: number): number;
  isLeaf(m: number): boolean;
  colorOf(m: number): THREE.Color;
};

export class FallingLeaves {
  readonly group = new THREE.Group();
  private leaves: Leaf[] = [];
  private spots: Spot[] = [];
  private mesh: THREE.InstancedMesh;
  private dummy = new THREE.Object3D();
  private time = 0;
  private due = 0;
  private autumn = new THREE.Color(0.78, 0.5, 0.12);

  constructor() {
    this.group.name = "falling leaves";
    const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    // lit as if facing the sky, whichever way a leaf is turned (thin leaves let light through; none goes black)
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace("#include <defaultnormal_vertex>", "vec3 transformedNormal = normalMatrix * vec3(0.0, 1.0, 0.0);");
      sh.fragmentShader = sh.fragmentShader.replace("#include <normal_fragment_begin>", "float faceDirection = 1.0;\nvec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;");
    };
    mat.customProgramCacheKey = () => "falling-leaves";
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, MAX);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.group.add(this.mesh);
  }

  /** How many leaves are in the air (or lying on the ground, about to fade) right now. */
  get count(): number {
    return this.leaves.length;
  }
  /** How many places it has found that leaves can fall from. */
  get spotCount(): number {
    return this.spots.length;
  }
  /** Forget every leaf and spot (a new world). */
  clear(): void {
    this.leaves.length = 0;
    this.spots.length = 0;
    this.mesh.count = 0;
  }

  /**
   * Move the leaves on, find new spots near `centre` (metres, in the world's own space) and let new leaves go:
   * `amount` 0 = none, 1 = normal, 2 = lots; `wind` as the world's Wind.
   */
  update(dt: number, centre: THREE.Vector3, world: LeafWorld, amount: number, wind: number): void {
    this.time += dt;
    const V = world.voxel;
    if (amount > 0) this.look(centre, world, Math.ceil(3 * Math.min(2, amount)));
    // let new leaves go: more spots, more wind, more leaves
    if (amount > 0 && this.spots.length) {
      this.due += dt * amount * (0.5 + wind) * Math.min(this.spots.length, 24) * 0.09;
      while (this.due >= 1) {
        this.due -= 1;
        const s = this.spots[Math.floor(Math.random() * this.spots.length)];
        if (world.get(s.x, s.y, s.z) !== s.m) {
          this.spots.splice(this.spots.indexOf(s), 1); // the leaves have gone (cut, or the chunk moved)
          continue;
        }
        if (this.leaves.length < MAX) this.drop(s, V, world);
      }
    } else this.due = 0;

    const gust = 0.6 + 0.4 * Math.sin(this.time * 0.35);
    let n = 0;
    for (let i = this.leaves.length - 1; i >= 0; i--) {
      const l = this.leaves[i];
      l.life += dt;
      const far = l.pos.distanceToSquared(centre) > 40 * 40;
      if (l.life > l.max || far) {
        this.leaves.splice(i, 1);
        continue;
      }
      if (l.landed <= 0) {
        // flutter: a slow fall that rocks from side to side, pushed along by the wind
        const rock = Math.sin(this.time * 2.3 + l.phase);
        l.vel.x += (Math.cos(this.time * 1.7 + l.phase) * 0.9 + wind * gust * 0.6 - l.vel.x) * Math.min(1, dt * 1.5);
        l.vel.z += (Math.sin(this.time * 1.3 + l.phase * 1.7) * 0.7 + wind * gust * 0.35 - l.vel.z) * Math.min(1, dt * 1.5);
        l.vel.y = -(0.42 + 0.22 * Math.abs(rock));
        l.pos.addScaledVector(l.vel, dt);
        l.rot.x += l.spin.x * dt;
        l.rot.y += l.spin.y * dt;
        l.rot.z += rock * dt * 2;
        const m = world.get(Math.floor(l.pos.x / V), Math.floor(l.pos.y / V), Math.floor(l.pos.z / V));
        if (m && !world.isLeaf(m) && l.life > 0.3) {
          // touched down (water too): lie flat on top and fade a little later
          l.pos.y = (Math.floor(l.pos.y / V) + 1) * V + 0.01;
          l.landed = 0.001;
          l.rot.set(-Math.PI / 2, 0, l.rot.z);
          l.max = Math.min(l.max, l.life + 2 + Math.random() * 2.5);
        }
      } else l.landed += dt;
      const fade = Math.min(1, (l.max - l.life) / 0.8, l.life / 0.25);
      this.dummy.position.copy(l.pos);
      this.dummy.rotation.copy(l.rot);
      this.dummy.scale.setScalar(l.size * Math.max(0.05, fade));
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(n, this.dummy.matrix);
      this.mesh.setColorAt(n, l.color);
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    for (const s of this.spots) s.age += dt;
    // old spots go, so the list follows the player around
    if (this.spots.length >= SPOTS) this.spots.sort((a, b) => a.age - b.age).length = SPOTS - 4;
  }

  /** Try a few random columns near `centre` for a leaf block with air under it. */
  private look(centre: THREE.Vector3, world: LeafWorld, tries: number): void {
    const V = world.voxel;
    const R = Math.round(16 / V);
    const cx = Math.floor(centre.x / V), cy = Math.floor(centre.y / V), cz = Math.floor(centre.z / V);
    for (let t = 0; t < tries; t++) {
      const x = cx + Math.floor((Math.random() * 2 - 1) * R), z = cz + Math.floor((Math.random() * 2 - 1) * R);
      // from high above the player down to a little below (2 voxels at a time; leaves come in clumps)
      for (let y = cy + Math.round(24 / V); y > cy - Math.round(8 / V); y -= 2) {
        const m = world.get(x, y, z);
        if (!m) continue;
        if (!world.isLeaf(m)) break; // ground or something else: nothing under it can fall from here
        if (!world.get(x, y - 1, z) && !world.get(x, y - 2, z)) {
          // the underside of some leaves
          if (!this.spots.some((s) => Math.abs(s.x - x) < 6 && Math.abs(s.z - z) < 6 && Math.abs(s.y - y) < 8)) this.spots.push({ x, y, z, m, age: 0 });
          break;
        }
      }
    }
  }

  private drop(s: Spot, V: number, world: LeafWorld): void {
    const shade = 1 + Math.random() * 0.35; // lit through, so a little brighter than the clump
    const color = world.colorOf(s.m).multiplyScalar(shade);
    if (Math.random() < 0.12) color.lerp(this.autumn, 0.55 + Math.random() * 0.3); // now and then an old, yellowed one
    this.leaves.push({
      pos: new THREE.Vector3((s.x + Math.random()) * V, (s.y - 0.2) * V, (s.z + Math.random()) * V),
      vel: new THREE.Vector3(),
      spin: new THREE.Vector3((Math.random() - 0.5) * 3, (Math.random() - 0.5) * 4, 0),
      rot: new THREE.Euler(Math.random() * 3, Math.random() * 3, Math.random() * 3),
      phase: Math.random() * 10,
      life: 0,
      max: 16 + Math.random() * 6,
      landed: 0,
      size: 0.16 + Math.random() * 0.08,
      color,
    });
  }
}
