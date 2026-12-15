export { Node, type PropDef } from "./Node";
export { Node3D } from "./nodes/Node3D";
export { MeshInstance3D, type MeshShape } from "./nodes/MeshInstance3D";
export { Camera3D } from "./nodes/Camera3D";
export { DirectionalLight3D } from "./nodes/DirectionalLight3D";
export { OmniLight3D } from "./nodes/OmniLight3D";
export { registerNodeType, getNodeType, createNode, listNodeTypes, type NodeClass } from "./registry";
export { serializeScene, deserializeScene, getPropValue, setPropValue, type SceneJSON, type NodeJSON } from "./scene";
