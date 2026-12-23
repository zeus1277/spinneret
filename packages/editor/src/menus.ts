/** The editor's menu bar: File, Edit, Scene, Project, Plugins, Debug, View, Help. */

export type MenuItem = { label: string; shortcut?: string; run(): void; disabled?: boolean; checked?: boolean } | "-";
export type Menu = { label: string; items: MenuItem[] };

export type MenuContext = {
  hasProject: boolean;
  canUndo: boolean;
  canRedo: boolean;
  hasSelection: boolean;
  plugins: { id: string; name: string; enabled: boolean }[];
  save(): void;
  newScene(): void;
  backToProjects(): void;
  exportGame(): void;
  undo(): void;
  redo(): void;
  duplicate(): void;
  deleteNode(): void;
  addNode(): void;
  levelScript(): void;
  playScene(): void;
  play(): void;
  setMainScene(): void;
  openSettings(tab: "input" | "autoload" | "general"): void;
  openPlugins(): void;
  togglePlugin(id: string, on: boolean): void;
  showBottom(tab: string): void;
  showView(view: "2d" | "3d"): void;
  openHelp(page?: string): void;
  /** Menu items that editor plugins add (they show in the Plugins menu). */
  pluginItems?: { label: string; plugin?: string }[];
  runPluginItem?(item: { label: string }): void;
  /** Only in the desktop app: ask GitHub for a newer Spinneret now. */
  checkForUpdates?(): void;
};

export function buildMenus(c: MenuContext): Menu[] {
  const p = !c.hasProject;
  return [
    {
      label: "File",
      items: [
        { label: "New scene…", run: c.newScene, disabled: p },
        { label: "Save", shortcut: "Ctrl+S", run: c.save, disabled: p },
        "-",
        { label: "Export game…", run: c.exportGame },
        "-",
        { label: "Back to projects", run: c.backToProjects },
      ],
    },
    {
      label: "Edit",
      items: [
        { label: "Undo", shortcut: "Ctrl+Z", run: c.undo, disabled: p || !c.canUndo },
        { label: "Redo", shortcut: "Ctrl+Shift+Z", run: c.redo, disabled: p || !c.canRedo },
        "-",
        { label: "Duplicate node", shortcut: "Ctrl+D", run: c.duplicate, disabled: p || !c.hasSelection },
        { label: "Delete node", shortcut: "Del", run: c.deleteNode, disabled: p || !c.hasSelection },
      ],
    },
    {
      label: "Scene",
      items: [
        { label: "Add node…", run: c.addNode, disabled: p },
        { label: "Level script", run: c.levelScript, disabled: p },
        "-",
        { label: "Play this scene", shortcut: "F6", run: c.playScene, disabled: p },
        { label: "Make this the main scene", run: c.setMainScene, disabled: p },
      ],
    },
    {
      label: "Project",
      items: [
        { label: "Input Map (controls)…", run: () => c.openSettings("input"), disabled: p },
        { label: "Autoloads…", run: () => c.openSettings("autoload"), disabled: p },
        { label: "Settings…", run: () => c.openSettings("general"), disabled: p },
      ],
    },
    {
      label: "Plugins",
      items: [
        { label: "Manage plugins…", run: c.openPlugins, disabled: p },
        ...(c.pluginItems?.length ? (["-"] as MenuItem[]) : []),
        ...(c.pluginItems ?? []).map((it) => ({ label: it.label, run: () => c.runPluginItem?.(it), disabled: p })),
        ...(c.plugins.length ? (["-"] as MenuItem[]) : []),
        ...c.plugins.map((pl) => ({ label: pl.name, checked: pl.enabled, run: () => c.togglePlugin(pl.id, !pl.enabled), disabled: p })),
      ],
    },
    {
      label: "Debug",
      items: [
        { label: "Play game", shortcut: "F5", run: c.play, disabled: p },
        { label: "Play this scene", shortcut: "F6", run: c.playScene, disabled: p },
        "-",
        { label: "Debugger", run: () => c.showBottom("debugger"), disabled: p },
        { label: "Output", run: () => c.showBottom("output"), disabled: p },
      ],
    },
    {
      label: "View",
      items: [
        { label: "2D", run: () => c.showView("2d"), disabled: p },
        { label: "3D", run: () => c.showView("3d"), disabled: p },
        "-",
        { label: "Assets", run: () => c.showBottom("assets"), disabled: p },
        { label: "Output", run: () => c.showBottom("output"), disabled: p },
        { label: "Debugger", run: () => c.showBottom("debugger"), disabled: p },
      ],
    },
    {
      label: "Help",
      items: [
        { label: "Help", shortcut: "F1", run: () => c.openHelp() },
        { label: "Silk language", run: () => c.openHelp("guide-silk") },
        { label: "Plugins", run: () => c.openHelp("guide-plugins") },
        { label: "Keyboard shortcuts", run: () => c.openHelp("guide-shortcuts") },
        ...(c.checkForUpdates ? (["-", { label: "Check for updates…", run: c.checkForUpdates }] as MenuItem[]) : []),
      ],
    },
  ];
}
