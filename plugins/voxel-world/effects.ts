/**
 * Little effects that make blocks feel solid: chips that fly while you mine, a burst of pieces when a block breaks,
 * and a quick pop when one is placed. All the pieces are one instanced mesh (cheap, however many there are).
 */
import * as THREE from "three";

const MAX = 900;

type Bit = { pos: THREE.Vector3; vel: THREE.Vector3; life: number; max: number; size: number; color: THREE.Color };
type Pop = { mesh: THREE.Mesh; t: number };

export class Effects {
  readonly group = new THREE.Group();
  private bits: Bit[] = [];
  private pops: Pop[] = [];
  private mesh: THREE.InstancedMesh;
  private dummy = new THREE.Object3D();
  private popGeo = new THREE.BoxGeometry(1, 1, 1);

  constructor() {
    this.group.name = "effects";
    const mat = new THREE.MeshLambertMaterial({ vertexColors: false });
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, MAX);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.group.add(this.mesh);
  }

  get count(): number {
    return this.bits.length;
  }

  /** Pieces flying out of a point (metres): `n` of them, in shades of `color`, at about `speed` m/s. */
  burst(at: THREE.Vector3, color: THREE.Color, n: number, speed = 3, size = 0.09, spread = 0.4): void {
    for (let i = 0; i < n && this.bits.length < MAX; i++) {
      const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8 + 0.3, Math.random() - 0.5).normalize();
      const shade = 0.75 + Math.random() * 0.4;
      this.bits.push({
        pos: at.clone().add(new THREE.Vector3((Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread)),
        vel: dir.multiplyScalar(speed * (0.5 + Math.random() * 0.7)),
        life: 0,
        max: 0.5 + Math.random() * 0.5,
        size: size * (0.6 + Math.random() * 0.8),
        color: color.clone().multiplyScalar(shade),
      });
    }
  }

  /** A block appearing: a quick swell and fade over its box (centre and size in metres). */
  pop(centre: THREE.Vector3, size: number, color: THREE.Color): void {
    const m = new THREE.Mesh(this.popGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, depthWrite: false }));
    m.position.copy(centre);
    m.scale.setScalar(size);
    this.group.add(m);
    this.pops.push({ mesh: m, t: 0 });
  }

  update(dt: number): void {
    let n = 0;
    const keep: Bit[] = [];
    for (const b of this.bits) {
      b.life += dt;
      if (b.life >= b.max) continue;
      b.vel.y -= 14 * dt;
      b.vel.multiplyScalar(1 - 1.5 * dt);
      b.pos.addScaledVector(b.vel, dt);
      keep.push(b);
      const s = b.size * (1 - (b.life / b.max) ** 2);
      this.dummy.position.copy(b.pos);
      this.dummy.rotation.set(b.life * 7, b.life * 5, 0);
      this.dummy.scale.setScalar(s);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(n, this.dummy.matrix);
      this.mesh.setColorAt(n, b.color);
      n++;
    }
    this.bits = keep;
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    for (const p of this.pops) {
      p.t += dt;
      const k = Math.min(1, p.t / 0.16);
      const base = p.mesh.userData.base ?? (p.mesh.userData.base = p.mesh.scale.x);
      p.mesh.scale.setScalar(base * (1.12 - 0.1 * k));
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = 0.55 * (1 - k);
      if (k >= 1) {
        this.group.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
      }
    }
    this.pops = this.pops.filter((p) => p.t < 0.16);
  }
}
