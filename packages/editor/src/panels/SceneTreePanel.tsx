import { useState } from "react";
import { listNodeTypes, type Node } from "@engine/runtime";
import type { EditorStore } from "../state/editorStore";
import { useEditorState } from "../useStore";

const ICONS: Record<string, string> = {
  Node: "○",
  Node3D: "✥",
  MeshInstance3D: "■",
  Camera3D: "🎥",
  DirectionalLight3D: "☀",
  OmniLight3D: "💡",
};

function Row({ node, depth, store }: { node: Node; depth: number; store: EditorStore }) {
  const { selected } = store.getState();
  return (
    <>
      <div
        className={"tree-row" + (selected === node ? " selected" : "")}
        style={{ paddingLeft: 8 + depth * 14 }}
        onClick={() => store.select(node)}
      >
        <span className="icon">{ICONS[node.typeName] ?? "○"}</span>
        {node.name}
        {node.script && <span className="script-badge" title={node.script}>📜</span>}
      </div>
      {node.children.map((c) => (
        <Row key={c.getPath()} node={c} depth={depth + 1} store={store} />
      ))}
    </>
  );
}

export function SceneTreePanel({ store }: { store: EditorStore }) {
  const { root, selected } = useEditorState(store);
  const [adding, setAdding] = useState(false);

  return (
    <section className="panel scene-tree">
      <div className="panel-title">
        Scene
        <div className="spacer" />
        <button title="Add child node" onClick={() => setAdding((a) => !a)}>
          ＋
        </button>
        <button
          title="Delete node (Del)"
          disabled={!selected || selected === root}
          onClick={() => selected && store.deleteNode(selected)}
        >
          🗑
        </button>
      </div>
      {adding && (
        <div className="add-menu">
          <div className="hint">Add as child of {(selected ?? root).name}:</div>
          {listNodeTypes().map((t) => (
            <div
              key={t}
              className="tree-row"
              onClick={() => {
                store.addNode(t);
                setAdding(false);
              }}
            >
              <span className="icon">{ICONS[t] ?? "○"}</span>
              {t}
            </div>
          ))}
        </div>
      )}
      <div className="panel-body">
        <Row node={root} depth={0} store={store} />
      </div>
    </section>
  );
}
