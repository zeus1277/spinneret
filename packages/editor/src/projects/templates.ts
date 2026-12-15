// Relative import (not "@engine/runtime") so the dev server can use this file directly.
import { DEFAULT_INPUT_MAP } from "../../../runtime/src/input/defaults";

export type ProjectType = "2d" | "3d";

const json = (v: unknown) => JSON.stringify(v, null, 2) + "\n";
const vec3 = (x = 0, y = 0, z = 0) => [x, y, z];

function scene2d() {
  return {
    version: 1,
    root: {
      type: "Node2D",
      name: "Main",
      props: { position: [0, 0], rotationDegrees: 0, scale: [1, 1], zIndex: 0 },
      children: [
        {
          type: "Camera2D",
          name: "Camera2D",
          props: { position: [160, 90], rotationDegrees: 0, scale: [1, 1], zIndex: 0, current: true, zoom: 1 },
          children: [],
        },
      ],
    },
  };
}

function scene3d() {
  return {
    version: 1,
    root: {
      type: "Node3D",
      name: "Main",
      props: { position: vec3(), rotation: vec3(), scale: vec3(1, 1, 1) },
      children: [
        {
          type: "Camera3D",
          name: "Camera3D",
          props: { position: vec3(0, 2, 5), rotation: vec3(-21.8, 0, 0), scale: vec3(1, 1, 1), fov: 75, current: true },
          children: [],
        },
        {
          type: "DirectionalLight3D",
          name: "Sun",
          props: { position: vec3(2, 4, 2), rotation: vec3(-45, 30, 0), scale: vec3(1, 1, 1), color: "#ffffff", intensity: 1.5 },
          children: [],
        },
        {
          type: "MeshInstance3D",
          name: "Floor",
          props: { position: vec3(0, -0.5, 0), rotation: vec3(), scale: vec3(1, 1, 1), mesh: { kind: "plane", size: 10 }, color: "#556b4e" },
          children: [],
        },
      ],
    },
  };
}

/** Every file a brand-new project starts with, by path. */
export function templateFiles(name: string, type: ProjectType): Record<string, string> {
  const project: Record<string, unknown> = {
    name,
    type,
    mainScene: "scenes/main.scene.json",
    input: DEFAULT_INPUT_MAP,
  };
  if (type === "2d") project.display = { width: 320, height: 180, stretch: "pixel" };
  return {
    "project.json": json(project),
    "scenes/main.scene.json": json(type === "2d" ? scene2d() : scene3d()),
    "scripts/.gitkeep": "",
    "assets/.gitkeep": "",
  };
}
