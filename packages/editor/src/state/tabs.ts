export type TabsState = {
  /** Open script paths, in tab order. */
  tabs: string[];
  /** "3d" for the scene view, or a script path. */
  active: "3d" | string;
  /** Scripts with unsaved changes. */
  dirty: Set<string>;
};

export type Tabs = ReturnType<typeof createTabs>;

/** The tabs across the top of the center area: 3D plus one per open script. */
export function createTabs() {
  let state: TabsState = { tabs: [], active: "3d", dirty: new Set() };
  const listeners = new Set<() => void>();
  const set = (next: Partial<TabsState>) => {
    state = { ...state, ...next };
    for (const l of [...listeners]) l();
  };
  return {
    getState: () => state,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    open(path: string) {
      set({ tabs: state.tabs.includes(path) ? state.tabs : [...state.tabs, path], active: path });
    },
    activate(id: "3d" | string) {
      set({ active: id });
    },
    close(path: string) {
      const i = state.tabs.indexOf(path);
      if (i === -1) return;
      const tabs = state.tabs.filter((t) => t !== path);
      const dirty = new Set(state.dirty);
      dirty.delete(path);
      const active = state.active === path ? (tabs[Math.min(i, tabs.length - 1)] ?? "3d") : state.active;
      set({ tabs, active, dirty });
    },
    setDirty(path: string, isDirty: boolean) {
      if (state.dirty.has(path) === isDirty) return;
      const dirty = new Set(state.dirty);
      if (isDirty) dirty.add(path);
      else dirty.delete(path);
      set({ dirty });
    },
  };
}
