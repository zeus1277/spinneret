import { createNode, getPropValue, setPropValue, type Node } from "@engine/runtime";

export type EditorState = {
  root: Node;
  selected: Node | null;
  dirty: boolean;
  /** Bumps on every change so React re-renders. */
  version: number;
};

export type EditorStore = ReturnType<typeof createEditorStore>;

function isInside(node: Node, ancestor: Node): boolean {
  for (let p: Node | null = node; p; p = p.parent) if (p === ancestor) return true;
  return false;
}

/** All editor state lives here; panels read it and call these actions. */
export function createEditorStore(initialRoot: Node) {
  let state: EditorState = { root: initialRoot, selected: null, dirty: false, version: 0 };
  const listeners = new Set<() => void>();

  const emit = (patch: Partial<EditorState>, dirty: boolean) => {
    const nextDirty = patch.dirty === false ? false : dirty || state.dirty;
    state = { ...state, ...patch, dirty: nextDirty, version: state.version + 1 };
    for (const l of [...listeners]) l();
  };

  return {
    getState: () => state,

    subscribe(fn: () => void): () => void {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    /** Replace the whole scene (e.g. after opening a file). */
    setRoot(root: Node) {
      emit({ root, selected: null, dirty: false }, false);
    },

    select(node: Node | null) {
      emit({ selected: node }, false);
    },

    addNode(typeName: string, parent?: Node): Node {
      const node = createNode(typeName);
      node.name = typeName;
      (parent ?? state.selected ?? state.root).addChild(node);
      emit({ selected: node }, true);
      return node;
    },

    deleteNode(node: Node) {
      if (node === state.root || !node.parent) return;
      const selected = state.selected && isInside(state.selected, node) ? null : state.selected;
      node.parent.removeChild(node);
      emit({ selected }, true);
    },

    rename(node: Node, name: string) {
      const trimmed = name.trim();
      if (!trimmed || trimmed === node.name) return;
      const parent = node.parent;
      if (parent) {
        // Re-adding runs the unique-name check against siblings.
        const index = parent.children.indexOf(node);
        parent.removeChild(node);
        node.name = trimmed;
        parent.addChild(node, index);
      } else {
        node.name = trimmed;
      }
      emit({}, true);
    },

    getProp(node: Node, name: string): unknown {
      const def = (node.constructor as typeof Node).props.find((p) => p.name === name);
      return def ? getPropValue(node, def) : undefined;
    },

    setProp(node: Node, name: string, value: unknown) {
      const def = (node.constructor as typeof Node).props.find((p) => p.name === name);
      if (!def) return;
      setPropValue(node, def, value);
      emit({}, true);
    },

    setScript(node: Node, path: string | undefined) {
      node.script = path || undefined;
      emit({}, true);
    },

    /** Call after something changed a node directly (e.g. the move gizmo). */
    touched() {
      emit({}, true);
    },

    markSaved() {
      emit({ dirty: false }, false);
    },
  };
}
