import { AnimationPlayer, propsOf, getPropValue, setPropValue, type Node } from "@engine/runtime";
import type { EditorStore } from "../state/editorStore";

export type AnimEditState = {
  player: AnimationPlayer | null;
  anim: string;
  time: number;
  /** Previewing with ▶ in the editor. */
  playing: boolean;
  selectedKey: { track: number; key: number } | null;
};

/**
 * The Animation panel's session: which AnimationPlayer is pinned, the playhead, and previewing.
 * Previewing changes node properties, so the values from before are remembered: closing the panel puts them
 * back, and saving writes them instead of the previewed pose.
 */
export function createAnimEdit(store: EditorStore) {
  let state: AnimEditState = { player: null, anim: "", time: 0, playing: false, selectedKey: null };
  const listeners = new Set<() => void>();
  const originals = new Map<Node, Map<string, unknown>>();
  let root = store.getState().root;

  const emit = (patch: Partial<AnimEditState>) => {
    state = { ...state, ...patch };
    for (const fn of [...listeners]) fn();
  };

  const remember = () => {
    const { player, anim } = state;
    const a = player?.animations[anim];
    const base = player?.parent;
    if (!a || !base) return;
    for (const tr of a.tracks) {
      const n = base.getNode(tr.path);
      const def = n && propsOf(n).find((d) => d.name === tr.prop);
      if (!n || !def) continue;
      let m = originals.get(n);
      if (!m) originals.set(n, (m = new Map()));
      if (!m.has(tr.prop)) m.set(tr.prop, structuredClone(getPropValue(n, def)));
    }
  };

  const restore = () => {
    for (const [n, m] of originals)
      for (const [prop, v] of m) {
        const def = propsOf(n).find((d) => d.name === prop);
        if (def) setPropValue(n, def, v);
      }
  };

  const preview = () => {
    if (!state.player || !state.anim) return;
    remember();
    state.player.apply(state.anim, state.time);
  };

  const api = {
    getState: () => state,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    open(player: AnimationPlayer) {
      if (state.player === player) return;
      if (state.player) api.close();
      emit({ player, anim: player.animationNames()[0] ?? "", time: 0, playing: false, selectedKey: null });
    },

    close() {
      restore();
      originals.clear();
      emit({ player: null, anim: "", time: 0, playing: false, selectedKey: null });
    },

    setAnim(name: string) {
      emit({ anim: name, time: Math.min(state.time, state.player?.animations[name]?.length ?? 0), selectedKey: null });
      api.refresh();
    },

    seek(t: number) {
      const len = state.player?.animations[state.anim]?.length ?? 0;
      emit({ time: Math.max(0, Math.min(t, len)) });
      preview();
    },

    /** Re-apply the pose (after keys changed). */
    refresh() {
      preview();
      emit({});
    },

    select(selectedKey: AnimEditState["selectedKey"]) {
      emit({ selectedKey });
    },

    setPlaying(playing: boolean) {
      emit({ playing });
    },

    /** Run `fn` (e.g. serializing the scene) with the un-animated values in place, then put the preview back. */
    restoreForSave<T>(fn: () => T): T {
      if (!originals.size) return fn();
      restore();
      try {
        return fn();
      } finally {
        preview();
      }
    },

  };

  store.subscribe(() => {
    const r = store.getState().root;
    if (r === root) return;
    root = r;
    if (state.player) api.close();
  });

  return api;
}

export type AnimEdit = ReturnType<typeof createAnimEdit>;
