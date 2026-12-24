/**
 * Sky: a day and night cycle for 3D worlds. A sky dome with a sun, a moon and stars, colours that change through the
 * day (blue noon, orange sunsets, dark star-filled nights), blocky clouds drifting overhead, and it drives the scene's
 * sun light (direction, colour, strength, shadows near the camera) and the WorldEnvironment's ambient light and fog.
 */
import * as THREE from "three";
import { Node3D, Signal, type PropDef } from "@engine/runtime";
import { WATER_SKY } from "./water";

type Env = { ambientColor: string; ambientEnergy: number; fogColor: string; skyTop: string; skyHorizon: string; skyBottom: string; color: string };
type SunNode = Node3D & { light?: THREE.DirectionalLight; intensity?: number; color?: string };

/** The colours of one moment of the day. */
type Look = { zenith: THREE.Color; horizon: THREE.Color; light: THREE.Color; lightPower: number; ambient: THREE.Color; ambientPower: number };
const look = (zenith: string, horizon: string, light: string, lightPower: number, ambient: string, ambientPower: number): Look => ({
  zenith: new THREE.Color(zenith),
  horizon: new THREE.Color(horizon),
  light: new THREE.Color(light),
  lightPower,
  ambient: new THREE.Color(ambient),
  ambientPower,
});
const DAY = look("#3a7bd5", "#cfe6f7", "#fff4e0", 2.3, "#e6eeff", 0.75);
const GOLDEN = look("#4a78c0", "#ffd3a0", "#ffd9a8", 1.7, "#ffe6cc", 0.62);
const SUNSET = look("#2b3f7a", "#ff8a4c", "#ff9a5c", 0.9, "#ffc6a0", 0.42);
const DUSK = look("#141d3c", "#5a4370", "#8a7aff", 0.3, "#8c96c8", 0.34);
const NIGHT = look("#03060f", "#121b38", "#a9bcff", 0.55, "#7c8ac0", 0.34);

function mixLook(a: Look, b: Look, t: number): Look {
  return {
    zenith: a.zenith.clone().lerp(b.zenith, t),
    horizon: a.horizon.clone().lerp(b.horizon, t),
    light: a.light.clone().lerp(b.light, t),
    lightPower: a.lightPower + (b.lightPower - a.lightPower) * t,
    ambient: a.ambient.clone().lerp(b.ambient, t),
    ambientPower: a.ambientPower + (b.ambientPower - a.ambientPower) * t,
  };
}
const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The sun's direction at a time of day (hours, 0–24): it rises in the east at 6, is highest at 12, sets at 18. */
export function sunDirection(hours: number, out = new THREE.Vector3()): THREE.Vector3 {
  const a = ((hours - 6) / 24) * Math.PI * 2;
  return out.set(Math.cos(a), Math.sin(a), 0.28).normalize();
}

/** How the sky looks for a sun this high (its direction's y, −1 to 1). */
export function skyLook(sunY: number): Look {
  if (sunY > 0.35) return DAY;
  if (sunY > 0.12) return mixLook(GOLDEN, DAY, smooth(0.12, 0.35, sunY));
  if (sunY > -0.04) return mixLook(SUNSET, GOLDEN, smooth(-0.04, 0.12, sunY));
  if (sunY > -0.2) return mixLook(DUSK, SUNSET, smooth(-0.2, -0.04, sunY));
  return mixLook(NIGHT, DUSK, smooth(-0.45, -0.2, sunY));
}

const DOME_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww; // always at the very back
}`;
const DOME_FRAG = /* glsl */ `
uniform vec3 uZenith, uHorizon, uSun, uSunColor, uGlow;
uniform float uNight, uTime;
varying vec3 vDir;
float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
void main() {
  vec3 d = normalize(vDir);
  float up = clamp(d.y, -1.0, 1.0);
  // the gradient: horizon colour low down, deepening toward the top; a little darker below the horizon
  vec3 col = mix(uHorizon, uZenith, pow(clamp(up, 0.0, 1.0), 0.55));
  col = mix(col, uHorizon * 0.7, clamp(-up * 3.0, 0.0, 1.0));
  // a warm glow around the sun (strongest at sunrise and sunset, near the horizon)
  float toSun = max(dot(d, uSun), 0.0);
  col += uGlow * pow(toSun, 6.0) * (1.0 - clamp(up, 0.0, 1.0) * 0.6);
  // the sun and the moon (opposite it): square, like a block game's
  vec3 s = uSun;
  vec3 ax = normalize(cross(s, vec3(0.0, 0.0, 1.0)));
  vec3 ay = cross(ax, s);
  vec2 q = vec2(dot(d, ax), dot(d, ay));
  if (dot(d, s) > 0.0 && max(abs(q.x), abs(q.y)) < 0.045) col = mix(col, uSunColor * 1.6 + 0.4, 0.95);
  vec2 m = vec2(dot(d, -ax), dot(d, ay));
  if (dot(d, -s) > 0.0 && max(abs(m.x), abs(m.y)) < 0.032) {
    float crater = step(0.6, hash(floor(vec3(m * 90.0, 1.0))));
    col = mix(col, vec3(0.86, 0.88, 0.95) - crater * 0.12, 0.9 * uNight + 0.15);
  }
  // stars at night, twinkling a little
  if (uNight > 0.01 && up > 0.0) {
    vec3 cell = floor(d * 220.0);
    float h = hash(cell);
    if (h > 0.9965) {
      float tw = 0.7 + 0.3 * sin(uTime * (2.0 + h * 5.0) + h * 40.0);
      col += vec3(0.9, 0.93, 1.0) * uNight * tw * smoothstep(0.0, 0.25, up);
    }
  }
  gl_FragColor = vec4(col, 1.0);
}`;

const CLOUD_VERT = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const CLOUD_FRAG = /* glsl */ `
uniform vec3 uCam, uLight;
uniform float uTime, uCover, uFade, uCell;
varying vec3 vWorld;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  // blocky clouds: one value per cell, drifting with the wind
  vec2 p = vWorld.xz + vec2(uTime * 1.6, uTime * 0.4);
  vec2 cell = floor(p / uCell);
  float n = noise(cell * 0.18) * 0.65 + noise(cell * 0.5 + 9.0) * 0.35;
  if (n < 1.0 - uCover) discard;
  float far = length(vWorld.xz - uCam.xz);
  float a = 0.82 * (1.0 - smoothstep(uFade * 0.55, uFade, far));
  if (a < 0.02) discard;
  // a slightly darker underside toward the edges of each cloud
  float edge = smoothstep(1.0 - uCover, 1.0 - uCover + 0.12, n);
  gl_FragColor = vec4(uLight * mix(0.82, 1.0, edge), a);
}`;

export class Sky extends Node3D {
  static override readonly typeName: string = "Sky";
  static override props: PropDef[] = [
    ...Node3D.props,
    { name: "time", kind: "number" },
    { name: "dayMinutes", kind: "number" },
    { name: "running", kind: "boolean" },
    { name: "sun", kind: "string" },
    { name: "environment", kind: "string" },
    { name: "clouds", kind: "boolean" },
    { name: "cloudHeight", kind: "number" },
    { name: "cloudCover", kind: "number" },
    { name: "shadows", kind: "boolean" },
    { name: "shadowDistance", kind: "number" },
  ];
  /** The time of day in hours (0–24): 6 sunrise, 12 noon, 18 sunset, 0 midnight. */
  time = 9;
  /** How long a whole day lasts, in real minutes (a block game's is 20). */
  dayMinutes = 20;
  /** Let time pass (off: it stays at Time). */
  running = true;
  /** The sun: a DirectionalLight3D, as a path from here. It's moved, turned and tinted through the day (the moon at night). */
  sun = "../Sun";
  /** The WorldEnvironment whose ambient light, sky and fog colours follow the time of day. */
  environment = "../WorldEnvironment";
  /** Blocky clouds drifting overhead. */
  clouds = true;
  /** How high the clouds float (metres). */
  cloudHeight = 120;
  /** How much of the sky is cloud (0–1). */
  cloudCover = 0.42;
  /** Shadows from the sun near the camera. */
  shadows = true;
  /** How far around the camera shadows reach (metres; more is blurrier). */
  shadowDistance = 56;
  /** The day turned over: a new day started (at midnight). */
  readonly newDay = new Signal<[day: number]>();
  /** How many whole days have passed. */
  day = 0;

  private dome: THREE.Mesh;
  private domeMat: THREE.ShaderMaterial;
  private cloudMesh: THREE.Mesh;
  private cloudMat: THREE.ShaderMaterial;
  private clock = 0;

  constructor() {
    super();
    this.domeMat = new THREE.ShaderMaterial({
      vertexShader: DOME_VERT,
      fragmentShader: DOME_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uZenith: { value: new THREE.Color() },
        uHorizon: { value: new THREE.Color() },
        uSun: { value: new THREE.Vector3(0, 1, 0) },
        uSunColor: { value: new THREE.Color() },
        uGlow: { value: new THREE.Color() },
        uNight: { value: 0 },
        uTime: { value: 0 },
      },
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 16), this.domeMat);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -100;
    this.dome.name = "sky dome";
    this.cloudMat = new THREE.ShaderMaterial({
      vertexShader: CLOUD_VERT,
      fragmentShader: CLOUD_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
      uniforms: { uCam: { value: new THREE.Vector3() }, uLight: { value: new THREE.Color(1, 1, 1) }, uTime: { value: 0 }, uCover: { value: 0.42 }, uFade: { value: 900 }, uCell: { value: 12 } },
    });
    this.cloudMesh = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000).rotateX(-Math.PI / 2), this.cloudMat);
    this.cloudMesh.frustumCulled = false;
    this.cloudMesh.renderOrder = 10;
    this.cloudMesh.name = "clouds";
  }

  /** 0 in full daylight, 1 deep in the night. */
  get darkness(): number {
    return 1 - smooth(-0.3, 0.1, sunDirection(this.time).y);
  }
  /** Is it night (the sun below the horizon)? */
  get isNight(): boolean {
    return sunDirection(this.time).y < -0.05;
  }
  /** Jump to a time of day (hours, 0–24). */
  setTime(hours: number): void {
    this.time = ((hours % 24) + 24) % 24;
  }
  save(): { time: number; day: number } {
    return { time: this.time, day: this.day };
  }
  load(data: { time?: number; day?: number } | null | undefined): void {
    if (!data) return;
    if (typeof data.time === "number") this.setTime(data.time);
    if (typeof data.day === "number") this.day = data.day;
  }

  override _engineStart(): void {
    const scene = this.object3d;
    scene.add(this.dome);
    scene.add(this.cloudMesh);
    this.applyNow(null);
  }

  override _engineProcess(delta: number): void {
    this.clock += delta;
    if (this.running && this.dayMinutes > 0) {
      const t = this.time + (delta / (this.dayMinutes * 60)) * 24;
      if (t >= 24) {
        this.day++;
        this.newDay.emit(this.day);
      }
      this.time = t % 24;
    }
    this.applyNow(this.viewer());
  }

  private cam: THREE.Camera | null = null;
  private camAge = 0;
  /** The camera being looked through (found again now and then, not searched for every frame). */
  private viewer(): THREE.Object3D | null {
    if (this.cam && this.cam.parent && this.camAge++ < 120) return this.cam;
    this.camAge = 0;
    let root: THREE.Object3D = this.object3d;
    while (root.parent) root = root.parent;
    let cam: THREE.Camera | null = null;
    root.traverse((o) => {
      if (!cam && (o as THREE.PerspectiveCamera).isPerspectiveCamera && o.visible) cam = o as THREE.Camera;
    });
    this.cam = cam;
    return cam;
  }

  private applyNow(cam: THREE.Object3D | null): void {
    const dir = sunDirection(this.time);
    const L = skyLook(dir.y);
    const night = 1 - smooth(-0.3, -0.02, dir.y);
    const u = this.domeMat.uniforms;
    u.uZenith.value.copy(L.zenith);
    u.uHorizon.value.copy(L.horizon);
    u.uSun.value.copy(dir);
    u.uSunColor.value.copy(L.light);
    // a strong orange glow near sunrise and sunset, a soft white one at noon
    const low = 1 - smooth(0.0, 0.45, Math.abs(dir.y));
    u.uGlow.value.setRGB(0.9 * low + 0.12, 0.45 * low + 0.1, 0.18 * low + 0.06).multiplyScalar(dir.y > -0.2 ? 1 : 0.2);
    u.uNight.value = night;
    WATER_SKY.value.copy(L.horizon).lerp(L.zenith, 0.35); // what the water mirrors
    u.uTime.value = this.clock;

    const camPos = new THREE.Vector3();
    if (cam) cam.getWorldPosition(camPos);
    const local = this.object3d.worldToLocal(camPos.clone());
    this.dome.position.copy(local);
    this.cloudMesh.visible = this.clouds;
    this.cloudMesh.position.set(local.x, this.cloudHeight, local.z);
    const cu = this.cloudMat.uniforms;
    cu.uCam.value.copy(camPos);
    cu.uTime.value = this.clock;
    cu.uCover.value = Math.max(0, Math.min(1, this.cloudCover));
    // clouds: white by day, warm at sunset, dim grey-blue at night
    cu.uLight.value.copy(L.light).lerp(new THREE.Color(1, 1, 1), 0.55).multiplyScalar(1 - night * 0.86);

    // the light: the sun by day, the moon (opposite) by night
    const sunNode = this.getNode(this.sun) as SunNode | null;
    const light = sunNode?.light;
    if (sunNode && light) {
      const from = dir.y > -0.08 ? dir : dir.clone().negate();
      const strength = dir.y > -0.08 ? L.lightPower * smooth(-0.08, 0.06, dir.y) : L.lightPower * smooth(-0.08, -0.25, dir.y);
      light.color.copy(L.light);
      light.intensity = Math.max(0.02, strength);
      // place it far up toward the sun from the camera, shining at the camera
      const o = sunNode.object3d;
      const parent = o.parent;
      const at = parent ? parent.worldToLocal(camPos.clone()) : camPos.clone();
      o.position.copy(at).addScaledVector(from, 150);
      o.lookAt(at); // (a light's lookAt points the way it shines: at the camera)
      light.castShadow = this.shadows;
      if (this.shadows) {
        const sc = light.shadow.camera as THREE.OrthographicCamera;
        const d = Math.max(8, this.shadowDistance);
        if (sc.right !== d || light.shadow.mapSize.x !== 2048) {
          light.shadow.mapSize.set(2048, 2048);
          light.shadow.bias = -0.0004;
          light.shadow.normalBias = 0.04;
          sc.left = sc.bottom = -d;
          sc.right = sc.top = d;
          sc.near = 1;
          sc.far = 400;
          sc.updateProjectionMatrix();
          light.shadow.map?.dispose();
          light.shadow.map = null;
        }
      }
    }
    // the environment's ambient light, sky and fog follow the time of day
    const env = this.getNode(this.environment) as unknown as Env | null;
    if (env && "ambientEnergy" in env) {
      env.ambientColor = "#" + L.ambient.getHexString();
      env.ambientEnergy = L.ambientPower;
      env.fogColor = "#" + L.horizon.getHexString();
      env.skyTop = "#" + L.zenith.getHexString();
      env.skyHorizon = "#" + L.horizon.getHexString();
      env.skyBottom = "#" + L.horizon.clone().multiplyScalar(0.6).getHexString();
      env.color = "#" + L.horizon.getHexString();
    }
  }
}
