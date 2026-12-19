import * as THREE from "three";
import { frameFor, type ParticleSim } from "./sim";

let dot: THREE.DataTexture | null = null;
/** The default particle: a soft round dot, made in code so it needs no image file. */
export function softDot(): THREE.Texture {
  if (dot) return dot;
  const n = 16;
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const d = Math.hypot(x + 0.5 - n / 2, y + 0.5 - n / 2) / (n / 2);
      const a = Math.max(0, Math.min(1, (1 - d) * 2.2));
      data.set([255, 255, 255, Math.round(a * 255)], (y * n + x) * 4);
    }
  dot = new THREE.DataTexture(data, n, n);
  dot.magFilter = THREE.LinearFilter;
  dot.needsUpdate = true;
  return dot;
}

/** Instanced quads with a per-particle colour (including alpha). */
export function particleMaterial(map: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { map: { value: map }, grid: { value: new THREE.Vector2(1, 1) } },
    vertexShader: /* glsl */ `
      attribute vec4 aColor;
      attribute float aFrame;
      uniform vec2 grid;
      varying vec4 vColor;
      varying vec2 vUv;
      void main() {
        vColor = aColor;
        // Flipbook: pick this particle's cell of the hframes × vframes grid (row 0 at the top).
        float col = mod(aFrame, grid.x);
        float row = floor(aFrame / grid.x);
        vUv = vec2((col + uv.x) / grid.x, 1.0 - (row + 1.0 - uv.y) / grid.y);
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D map;
      varying vec4 vColor;
      varying vec2 vUv;
      void main() {
        vec4 c = texture2D(map, vUv) * vColor;
        if (c.a < 0.004) discard;
        gl_FragColor = c;
      }`,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    side: THREE.DoubleSide,
  });
}

type Look = {
  size: number;
  scaleStart: number;
  scaleEnd: number;
  colorStart: string;
  colorEnd: string;
  fadeOut: boolean;
  blend: "normal" | "add";
  hframes: number;
  vframes: number;
  animate: boolean;
};

const ca = new THREE.Color();
const cb = new THREE.Color();
const m = new THREE.Matrix4();
const inv = new THREE.Matrix4();
const p = new THREE.Vector3();
const q = new THREE.Quaternion();
const s = new THREE.Vector3();
const zAxis = new THREE.Vector3(0, 0, 1);

/**
 * Copy live particles into the mesh's instances. `space` is the emitter's object when particles are in world
 * space: the mesh is its child, so positions are converted back into its local space.
 * `billboard` (3D) turns quads to face the camera.
 */
export function writeInstances(mesh: THREE.InstancedMesh, sim: ParticleSim, look: Look, space: THREE.Object3D | null, billboard?: THREE.Quaternion) {
  const n = sim.count;
  if (mesh.instanceMatrix.count < n) {
    const geo = mesh.geometry;
    const mat = mesh.material as THREE.ShaderMaterial;
    // Grow: InstancedMesh can't resize, so swap in bigger buffers.
    mesh.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(n * 16), 16);
    geo.setAttribute("aColor", new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4));
    geo.setAttribute("aFrame", new THREE.InstancedBufferAttribute(new Float32Array(n), 1));
    mat.needsUpdate = true;
  }
  if (!mesh.geometry.getAttribute("aColor")) {
    mesh.geometry.setAttribute("aColor", new THREE.InstancedBufferAttribute(new Float32Array(Math.max(n, 1) * 4), 4));
    mesh.geometry.setAttribute("aFrame", new THREE.InstancedBufferAttribute(new Float32Array(Math.max(n, 1)), 1));
  }
  const colors = mesh.geometry.getAttribute("aColor") as THREE.InstancedBufferAttribute;
  const frameAttr = mesh.geometry.getAttribute("aFrame") as THREE.InstancedBufferAttribute;
  const hf = Math.max(1, Math.floor(look.hframes || 1)), vf = Math.max(1, Math.floor(look.vframes || 1));
  const mat = mesh.material as THREE.ShaderMaterial;
  (mat.uniforms.grid.value as THREE.Vector2).set(hf, vf);
  const frames = hf * vf;
  const additive = look.blend === "add" ? THREE.AdditiveBlending : THREE.NormalBlending;
  if (mat.blending !== additive) {
    mat.blending = additive;
    mat.needsUpdate = true;
  }
  if (space) {
    space.updateWorldMatrix(true, false);
    inv.copy(space.matrixWorld).invert();
  }
  ca.set(look.colorStart);
  cb.set(look.colorEnd);
  const d = sim.dims;
  let k = 0;
  for (let i = 0; i < n; i++) {
    const life = sim.life[i];
    if (life < 0) continue;
    const scale = look.size * (look.scaleStart + (look.scaleEnd - look.scaleStart) * life);
    p.set(sim.pos[i * d], sim.pos[i * d + 1], d === 3 ? sim.pos[i * d + 2] : 0);
    // Spin around the axis facing the viewer.
    q.setFromAxisAngle(zAxis, sim.rot[i]);
    if (billboard) q.premultiply(billboard);
    m.compose(p, q, s.set(scale, scale, scale));
    if (space) m.premultiply(inv);
    mesh.setMatrixAt(k, m);
    frameAttr.setX(k, look.animate ? frameFor(life, frames) : i % frames);
    colors.setXYZW(k, ca.r + (cb.r - ca.r) * life, ca.g + (cb.g - ca.g) * life, ca.b + (cb.b - ca.b) * life, look.fadeOut ? 1 - life : 1);
    k++;
  }
  mesh.count = k;
  mesh.instanceMatrix.needsUpdate = true;
  colors.needsUpdate = true;
  frameAttr.needsUpdate = true;
}
