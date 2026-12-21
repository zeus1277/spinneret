import { pluginIcon } from "../plugins/plugins";
import { useEffect, useState } from "react";
import { listNodeTypes, type Node } from "@engine/runtime";
import type { EditorStore } from "../state/editorStore";
import type { ProjectActions } from "../App";
import { useEditorState } from "../useStore";
import { getDraggedPath, isDraggingPath } from "../dnd";

export const ICONS: Record<string, string> = {
  Node: "○",
  Node3D: "✥",
  MeshInstance3D: "■",
  ModelInstance3D: "🧊",
  Camera3D: "🎥",
  DirectionalLight3D: "☀",
  OmniLight3D: "💡",
  StaticBody3D: "🧱",
  RigidBody3D: "🪨",
  CharacterBody3D: "🧍",
  CollisionShape3D: "⬚",
  Control: "▭",
  Label: "🔤",
  Button: "🔘",
  Panel: "▬",
  ProgressBar: "📶",
  AudioPlayer: "🔊",
  AudioPlayer3D: "🔉",
  Node2D: "⊹",
  Sprite2D: "🖼",
  AnimatedSprite2D: "🎞",
  TileMapLayer: "▦",
  AnimationPlayer: "🎬",
  AnimationTree: "🔀",
  Particles2D: "✨",
  Timer: "⏲",
  Inventory: "🎒",
  CraftingStation: "🔥",
  Stat: "❤",
  DayNightCycle: "🌗",
  RayCast2D: "↘",
  Parallax2D: "🏔",
  Label2D: "🅣",
  TouchButton: "👆",
  VirtualJoystick: "🕹",
  CanvasModulate: "🌙",
  PointLight2D: "💡",
  LightOccluder2D: "▮",
  ScreenShader: "📺",
  BuildGhost: "👻",
  Particles3D: "✨",
  Camera2D: "🎦",
  StaticBody2D: "🧱",
  RigidBody2D: "🪨",
  CharacterBody2D: "🏃",
  Area2D: "◌",
  CollisionShape2D: "⬚",
};

type RowProps = { node: Node; depth: number; store: EditorStore; project?: ProjectActions };

function Row({ node, depth, store, project }: RowProps) {
  const { selected } = store.getState();
  const [dropping, setDropping] = useState(false);
  const classes = ["tree-row"];
  if (selected === node) classes.push("selected");
  if (node.owner) classes.push("owned");
  if (dropping) classes.push("drop-target");
  return (
    <>
      <div
        className={classes.join(" ")}
        style={{ paddingLeft: 8 + depth * 14 }}
        onClick={() => store.select(node)}
        onDragOver={(e) => {
          if (!isDraggingPath(e) || node.owner) return;
          e.preventDefault();
          e.stopPropagation();
          setDropping(true);
        }}
        onDragLeave={() => setDropping(false)}
        onDrop={(e) => {
          setDropping(false);
          const path = getDraggedPath(e);
          if (!path || node.owner) return;
          e.preventDefault();
          e.stopPropagation();
          project?.dropFile(path, node);
        }}
      >
        <span className="icon">{ICONS[node.typeName] ?? pluginIcon(node.typeName) ?? "○"}</span>
        {node.name}
        {node.instance && (
          <span
            className="badge"
            title={`Copy of ${node.instance} — double-click to open the original`}
            onDoubleClick={(e) => {
              e.stopPropagation();
              project?.openFile(node.instance!);
            }}
          >
            🔗
          </span>
        )}
        {node.script && (
          <span
            className="badge"
            title={`${node.script} — double-click to edit`}
            onDoubleClick={(e) => {
              e.stopPropagation();
              project?.openScript(node.script!);
            }}
          >
            {node.script?.endsWith(".silk") ? "🧵" : "📜"}
          </span>
        )}
      </div>
      {node.children.map((c) => (
        <Row key={c.getPath()} node={c} depth={depth + 1} store={store} project={project} />
      ))}
    </>
  );
}

export function SceneTreePanel({ store, project }: { store: EditorStore; project?: ProjectActions }) {
  const { root, selected } = useEditorState(store);
  const [adding, setAdding] = useState(false);
  // Scene → Add node… in the menu bar
  useEffect(() => {
    const open = () => setAdding(true);
    window.addEventListener("spinneret:add-node", open);
    return () => window.removeEventListener("spinneret:add-node", open);
  }, []);
  const [typeFilter, setTypeFilter] = useState("");
  const canEditSelected = !!selected && selected !== root && !selected.owner;

  return (
    <section className="panel scene-tree">
      <div className="panel-title">
        Scene
        <div className="spacer" />
        <button
          className={root.script ? "level-script has" : "level-script"}
          title={root.script ? `Level script: ${root.script}` : "Level script: make a script for this whole level (on the top node)"}
          disabled={!project}
          onClick={() => (root.script ? project?.openScript(root.script) : void project?.createScriptFor(root, "silk", "level"))}
        >
          📜
        </button>
        <button title="Add child node" onClick={() => setAdding((a) => !a)} disabled={!!selected?.owner}>
          ＋
        </button>
        <button
          title="Save branch as scene (make it a reusable prefab)"
          disabled={!canEditSelected || !project}
          onClick={() => selected && project?.saveBranchAsScene(selected).catch((e) => alert(String(e)))}
        >
          📦
        </button>
        <button
          title="Delete node (Del / Backspace)"
          disabled={!canEditSelected}
          onClick={() => selected && store.deleteNode(selected)}
        >
          🗑
        </button>
      </div>
      {adding && (
        <div className="add-menu">
          <div className="hint">Add as child of {(selected ?? root).name}:</div>
          <input
            autoFocus
            className="add-search"
            placeholder="Search node types…"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            onKeyDown={(e) => {
              const first = listNodeTypes().find((t) => t.toLowerCase().includes(typeFilter.toLowerCase()));
              if (e.key === "Enter" && first) {
                store.addNode(first);
                setAdding(false);
                setTypeFilter("");
              }
              if (e.key === "Escape") setAdding(false);
            }}
          />
          <div className="add-list">
          {listNodeTypes().filter((t) => t.toLowerCase().includes(typeFilter.toLowerCase())).map((t) => (
            <div
              key={t}
              className="tree-row"
              onClick={() => {
                store.addNode(t);
                setAdding(false);
                setTypeFilter("");
              }}
            >
              <span className="icon">{ICONS[t] ?? pluginIcon(t) ?? "○"}</span>
              {t}
            </div>
          ))}
          </div>
        </div>
      )}
      <div
        className="panel-body"
        onDragOver={(e) => isDraggingPath(e) && e.preventDefault()}
        onDrop={(e) => {
          const path = getDraggedPath(e);
          if (path) project?.dropFile(path, root);
        }}
      >
        <Row node={root} depth={0} store={store} project={project} />
      </div>
    </section>
  );
}
