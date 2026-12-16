import {
  createNode,
  deserializeScene,
  getPropValue,
  serializeScene,
  setPropValue,
  type Node,
  type SceneJSON,
} from "@engine/runtime";

/** Build a fresh instance node of a prefab. */
export function makeInstance(path: string, scenes: Record<string, SceneJSON>, name?: string): Node {
  const prefab = scenes[path];
  const fallback = path.split("/").pop()!.replace(/\.scene\.json$/, "");
  return deserializeScene(
    {
      version: 1,
      root: {
        type: prefab?.root.type ?? "Node",
        name: name ?? prefab?.root.name ?? fallback,
        instance: path,
        props: {},
        children: [],
      },
    },
    { scenes },
  );
}

const TRANSFORM_PROPS = ["position", "rotation", "scale"];

/** What clicking a node in the viewport should select: parts of a prefab select the prefab copy. */
export function pickTarget(node: Node): Node {
  return node.owner ?? node;
}

export type EditorState = {
  root: Node;
  selected: Node | null;
  dirty: boolean;
  canUndo: boolean;
  canRedo: boolean;
  /** Bumps on every change so React re-renders. */
  version: number;
};

export type EditorStore = ReturnType<typeof createEditorStore>;

/** One undoable change. `key` + `time` let quick repeated edits of the same field merge. */
type Step = { undo(): void; redo(): void; key?: string; time: number };

const HISTORY_LIMIT = 200;
const MERGE_MS = 600;

function isInside(node: Node, ancestor: Node): boolean {
  for (let p: Node | null = node; p; p = p.parent) if (p === ancestor) return true;
  return false;
}

function propDef(node: Node, name: string) {
  return (node.constructor as typeof Node).props.find((p) => p.name === name);
}

/** Rename through the parent so the unique-sibling-name rule still applies. */
function applyName(node: Node, name: string) {
  const parent = node.parent;
  if (!parent) {
    node.name = name;
    return;
  }
  const index = parent.children.indexOf(node);
  parent.removeChild(node);
  node.name = name;
  parent.addChild(node, index);
}

/** Props a drag in the 2D/3D views can change. */
const EDITABLE = ["position", "rotation", "rotationDegrees", "scale", "offset", "size"];
type Transform = Record<string, unknown>;
function snapshot(n: Node): Transform {
  const out: Transform = {};
  for (const def of (n.constructor as typeof Node).props) {
    if (EDITABLE.includes(def.name)) out[def.name] = getPropValue(n, def);
  }
  return out;
}
function restore(n: Node, t: Transform) {
  for (const def of (n.constructor as typeof Node).props) {
    if (def.name in t) setPropValue(n, def, t[def.name]);
  }
}

/** All editor state lives here; panels read it and call these actions. */
export function createEditorStore(initialRoot: Node) {
  let state: EditorState = {
    root: initialRoot,
    selected: null,
    dirty: false,
    canUndo: false,
    canRedo: false,
    version: 0,
  };
  const listeners = new Set<() => void>();
  let undoStack: Step[] = [];
  let redoStack: Step[] = [];
  const editing = new Map<Node, Transform>();

  const emit = (patch: Partial<EditorState>, dirty: boolean) => {
    const nextDirty = patch.dirty === false ? false : dirty || state.dirty;
    state = {
      ...state,
      ...patch,
      dirty: nextDirty,
      canUndo: undoStack.length > 0,
      canRedo: redoStack.length > 0,
      version: state.version + 1,
    };
    for (const l of [...listeners]) l();
  };

  /** Do a change now and remember how to undo it. */
  const record = (step: Omit<Step, "time">, patch: Partial<EditorState> = {}) => {
    const now = Date.now();
    const last = undoStack[undoStack.length - 1];
    step.redo();
    if (step.key && last?.key === step.key && now - last.time < MERGE_MS && redoStack.length === 0) {
      last.redo = step.redo;
      last.time = now;
    } else {
      undoStack.push({ ...step, time: now });
      if (undoStack.length > HISTORY_LIMIT) undoStack.shift();
    }
    redoStack = [];
    emit(patch, true);
  };

  /** Clear the selection if it's no longer in the scene. */
  const validSelection = () => {
    const s = state.selected;
    return s && isInside(s, state.root) ? s : null;
  };

  const store = {
    getState: () => state,

    subscribe(fn: () => void): () => void {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    /** Replace the whole scene (e.g. after opening a file). Clears undo history. */
    setRoot(root: Node) {
      undoStack = [];
      redoStack = [];
      emit({ root, selected: null, dirty: false }, false);
    },

    select(node: Node | null) {
      emit({ selected: node }, false);
    },

    /** Record a change that was already made live (e.g. a paint stroke) as one undo step. */
    recordStep(step: { undo(): void; redo(): void }) {
      record(step);
    },

    undo() {
      const step = undoStack.pop();
      if (!step) return;
      step.undo();
      redoStack.push(step);
      emit({ selected: validSelection() }, true);
    },

    redo() {
      const step = redoStack.pop();
      if (!step) return;
      step.redo();
      undoStack.push(step);
      emit({ selected: validSelection() }, true);
    },

    /** Add a node made elsewhere (e.g. a prefab instance) as one undoable step. */
    insertNode(node: Node, parent?: Node): Node {
      const target = parent ?? state.selected ?? state.root;
      const index = target.children.length;
      record(
        {
          redo: () => target.addChild(node, index),
          undo: () => target.removeChild(node),
        },
        { selected: node },
      );
      return node;
    },

    addNode(typeName: string, parent?: Node): Node {
      const node = createNode(typeName);
      node.name = typeName;
      return store.insertNode(node, parent);
    },

    deleteNode(node: Node) {
      if (node === state.root || !node.parent || node.owner) return;
      const parent = node.parent;
      const index = parent.children.indexOf(node);
      const selected = state.selected && isInside(state.selected, node) ? null : state.selected;
      record(
        {
          redo: () => parent.removeChild(node),
          undo: () => parent.addChild(node, index),
        },
        { selected },
      );
    },

    /** Swap one node for another in the same spot (used to turn a branch into a prefab instance). */
    replaceNode(oldNode: Node, newNode: Node) {
      const parent = oldNode.parent;
      if (!parent) return;
      const index = parent.children.indexOf(oldNode);
      record(
        {
          redo: () => {
            parent.removeChild(oldNode);
            parent.addChild(newNode, index);
          },
          undo: () => {
            parent.removeChild(newNode);
            parent.addChild(oldNode, index);
          },
        },
        { selected: newNode },
      );
    },

    /** Drop a copy of a prefab into the scene. */
    addInstance(path: string, scenes: Record<string, SceneJSON>, parent?: Node): Node {
      return store.insertNode(makeInstance(path, scenes), parent);
    },

    /** The scene file a branch would become if saved as a prefab (root placed at the origin). */
    branchToScene(node: Node): SceneJSON {
      const json = serializeScene(node);
      if ("position" in json.root.props) json.root.props.position = [0, 0, 0];
      return json;
    },

    /** Swap a branch for an instance of a prefab, keeping its name and placement. */
    replaceWithInstance(node: Node, path: string, scenes: Record<string, SceneJSON>): Node {
      const inst = makeInstance(path, scenes, node.name);
      for (const name of TRANSFORM_PROPS) {
        const from = propDef(node, name);
        const to = propDef(inst, name);
        if (from && to) setPropValue(inst, to, getPropValue(node, from));
      }
      store.replaceNode(node, inst);
      return inst;
    },

    rename(node: Node, name: string) {
      const trimmed = name.trim();
      if (!trimmed || trimmed === node.name || node.owner) return;
      const before = node.name;
      record({ redo: () => applyName(node, trimmed), undo: () => applyName(node, before) });
    },

    getProp(node: Node, name: string): unknown {
      const def = propDef(node, name);
      return def ? getPropValue(node, def) : undefined;
    },

    setProp(node: Node, name: string, value: unknown) {
      const def = propDef(node, name);
      if (!def) return;
      const before = getPropValue(node, def);
      record({
        key: `${node.getPath()}#${name}`,
        redo: () => setPropValue(node, def, value),
        undo: () => setPropValue(node, def, before),
      });
    },

    setScript(node: Node, path: string | undefined) {
      const before = node.script;
      const after = path || undefined;
      record({ redo: () => (node.script = after), undo: () => (node.script = before) });
    },

    /** Call before a gizmo drag starts. */
    beginEdit(node: Node) {
      editing.set(node, snapshot(node));
    },

    /** Call when a gizmo drag ends: records the whole drag as one step. */
    endEdit(node: Node) {
      const before = editing.get(node);
      editing.delete(node);
      if (!before) return;
      const after = snapshot(node);
      record({ redo: () => restore(node, after), undo: () => restore(node, before) });
    },

    /** Call after something changed a node directly (e.g. mid-drag with the gizmo). */
    touched() {
      emit({}, true);
    },

    markSaved() {
      emit({ dirty: false }, false);
    },
  };
  return store;
}
