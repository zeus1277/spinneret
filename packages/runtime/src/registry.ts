import { Node } from "./Node";
import { Node3D } from "./nodes/Node3D";
import { MeshInstance3D } from "./nodes/MeshInstance3D";
import { Camera3D } from "./nodes/Camera3D";
import { DirectionalLight3D } from "./nodes/DirectionalLight3D";
import { OmniLight3D } from "./nodes/OmniLight3D";
import { ModelInstance3D } from "./nodes/ModelInstance3D";
import { StaticBody3D, RigidBody3D, CharacterBody3D } from "./nodes/PhysicsBody3D";
import { CollisionShape3D } from "./nodes/CollisionShape3D";
import { Control, Label, Button, Panel, ProgressBar, HtmlBox } from "./ui/Control";
import { TouchButton, VirtualJoystick } from "./ui/TouchControls";
import { AudioPlayer, AudioPlayer3D } from "./nodes/AudioPlayer";
import { Node2D } from "./nodes2d/Node2D";
import { Sprite2D } from "./nodes2d/Sprite2D";
import { Camera2D } from "./nodes2d/Camera2D";
import { Parallax2D } from "./nodes2d/Parallax2D";
import { Label2D } from "./nodes2d/Label2D";
import { BuildGhost } from "./nodes2d/BuildGhost";
import { ScreenShader } from "./nodes/ScreenShader";
import { CanvasModulate, PointLight2D, LightOccluder2D } from "./nodes2d/Light2D";
import { AnimatedSprite2D } from "./nodes2d/AnimatedSprite2D";
import { Timer } from "./nodes/Timer";
import { Inventory } from "./survival/Inventory";
import { CraftingStation } from "./survival/CraftingStation";
import { Stat } from "./survival/Stat";
import { DayNightCycle } from "./survival/DayNightCycle";
import { RayCast2D } from "./nodes2d/RayCast2D";
import { AnimationPlayer } from "./animation/AnimationPlayer";
import { AnimationTree } from "./animation/AnimationTree";
import { Particles2D } from "./particles/Particles2D";
import { Particles3D } from "./particles/Particles3D";
import { WorldEnvironment } from "./environment/WorldEnvironment";
import { TileMapLayer } from "./tiles/TileMapLayer";
import { StaticBody2D, RigidBody2D, CharacterBody2D, Area2D } from "./nodes2d/PhysicsBody2D";
import { CollisionShape2D } from "./nodes2d/CollisionShape2D";

export type NodeClass = (new () => Node) & typeof Node;

const types = new Map<string, NodeClass>();

export function registerNodeType(cls: NodeClass): void {
  types.set(cls.typeName, cls);
}

export function getNodeType(typeName: string): NodeClass | undefined {
  return types.get(typeName);
}

/** Make a node by type name. Unknown names give a plain Node. */
export function createNode(typeName: string): Node {
  const cls = types.get(typeName);
  return cls ? new cls() : new Node();
}

export function listNodeTypes(): string[] {
  return [...types.keys()];
}

for (const t of [Node, Node3D, MeshInstance3D, Camera3D, DirectionalLight3D, OmniLight3D, ModelInstance3D, StaticBody3D, RigidBody3D, CharacterBody3D, CollisionShape3D, Control, Label, Button, Panel, ProgressBar, HtmlBox, TouchButton, VirtualJoystick, AudioPlayer, AudioPlayer3D, Node2D, Sprite2D, AnimatedSprite2D, TileMapLayer, Timer, Inventory, CraftingStation, Stat, DayNightCycle, RayCast2D, AnimationPlayer, AnimationTree, Particles2D, Particles3D, WorldEnvironment, ScreenShader, Camera2D, Parallax2D, Label2D, BuildGhost, CanvasModulate, PointLight2D, LightOccluder2D, StaticBody2D, RigidBody2D, CharacterBody2D, Area2D, CollisionShape2D]) {
  registerNodeType(t as NodeClass);
}
