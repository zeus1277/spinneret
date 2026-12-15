import { Node3D, Camera3D, DirectionalLight3D, MeshInstance3D } from "@engine/runtime";

/** What a brand-new scene looks like: a camera, a light and a floor. */
export function createDefaultScene(): Node3D {
  const root = new Node3D();
  root.name = "Main";

  const cam = new Camera3D();
  cam.name = "Camera3D";
  cam.current = true;
  cam.position.set(0, 2, 5);
  cam.rotation.x = -Math.atan2(2, 5);
  root.addChild(cam);

  const sun = new DirectionalLight3D();
  sun.name = "Sun";
  sun.position.set(2, 4, 2);
  sun.rotation.set(-Math.PI / 4, Math.PI / 6, 0);
  root.addChild(sun);

  const floor = new MeshInstance3D();
  floor.name = "Floor";
  floor.mesh = { kind: "plane", size: 10 };
  floor.color = "#556b4e";
  floor.position.y = -0.5;
  root.addChild(floor);

  return root;
}
