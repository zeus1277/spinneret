import * as THREE from "three";
import type { WorldEnvironment } from "./WorldEnvironment";

const DEFAULT_BG = "#4d5566";

/** The objects the Viewport adds to the 3D scene for the environment: a default/ambient light and a sky dome. */
export class EnvironmentParts {
  readonly ambient = new THREE.HemisphereLight("#dfe8ff", "#3a3530", 0.6);
  readonly skyMaterial = new THREE.ShaderMaterial({
    uniforms: {
      top: { value: new THREE.Color() },
      horizon: { value: new THREE.Color() },
      bottom: { value: new THREE.Color() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww; // always at the far plane
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 top; uniform vec3 horizon; uniform vec3 bottom;
      varying vec3 vDir;
      void main() {
        float y = vDir.y;
        vec3 c = y > 0.0 ? mix(horizon, top, pow(y, 0.6)) : mix(horizon, bottom, pow(-y, 0.4));
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide,
    depthWrite: false,
  });
  /** A big sphere around the camera with a gradient painted inside. */
  readonly sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), this.skyMaterial);

  constructor(private scene: THREE.Scene) {
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -1e9;
    this.sky.visible = false;
    scene.add(this.ambient);
    scene.add(this.sky);
    scene.background = new THREE.Color(DEFAULT_BG);
  }

  apply(env: WorldEnvironment | null): void {
    const scene = this.scene;
    const useSky = env?.background === "sky";
    this.sky.visible = useSky;
    if (useSky) {
      scene.background = null;
      this.skyMaterial.uniforms.top.value.set(env.skyTop);
      this.skyMaterial.uniforms.horizon.value.set(env.skyHorizon);
      this.skyMaterial.uniforms.bottom.value.set(env.skyBottom);
    } else {
      const c = env?.color ?? DEFAULT_BG;
      if (scene.background instanceof THREE.Color) scene.background.set(c);
      else scene.background = new THREE.Color(c);
    }
    this.ambient.color.set(env?.ambientColor ?? "#dfe8ff");
    this.ambient.intensity = env?.ambientEnergy ?? 0.6;
    if (env?.fog) {
      const f = scene.fog instanceof THREE.Fog ? scene.fog : (scene.fog = new THREE.Fog(env.fogColor));
      f.color.set(env.fogColor);
      f.near = env.fogNear;
      f.far = env.fogFar;
    } else scene.fog = null;
  }

  /** Keep the sky centred on the camera and inside its far plane. */
  follow(camera: THREE.Camera): void {
    if (!this.sky.visible) return;
    camera.getWorldPosition(this.sky.position);
    const far = (camera as THREE.PerspectiveCamera).far ?? 1000;
    this.sky.scale.setScalar(far * 0.9);
  }
}
