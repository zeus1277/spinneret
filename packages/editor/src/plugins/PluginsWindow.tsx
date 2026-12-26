import { useState } from "react";
import { isNewer, type PluginList } from "./plugins";

type Props = {
  plugins: PluginList | null;
  onToggle(id: string, on: boolean): Promise<void>;
  onAdd(id: string): Promise<void>;
  onUpdate(id: string): Promise<void>;
  onNew(name: string, author: string): Promise<string>;
  onEdit(path: string): void;
  onHelp(): void;
  onClose(): void;
};

/**
 * 🧩 Plugins: the project's plugins (turn on or off, edit), the official library (Add copies one into the
 * project to make it your own), and New plugin.
 */
export function PluginsWindow({ plugins, onToggle, onAdd, onUpdate, onNew, onEdit, onHelp, onClose }: Props) {
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [author, setAuthor] = useState("");
  const run = (fn: () => Promise<unknown>) => {
    setBusy(true);
    fn()
      .catch((e) => alert(String(e instanceof Error ? e.message : e)))
      .finally(() => setBusy(false));
  };
  const installed = plugins?.installed ?? [];
  const have = new Set(installed.map((p) => p.id));
  const library = (plugins?.library ?? []).filter((p) => !have.has(p.id));
  /** The newer official version of a plugin, if this Spinneret has one. */
  const newer = (p: (typeof installed)[number]) => (plugins?.library ?? []).find((l) => l.id === p.id && isNewer(l.version, p.version));
  const mainFile = (p: (typeof installed)[number]) =>
    `plugins/${p.id}/${p.main ?? Object.values(p.nodes ?? {})[0]?.file ?? "plugin.json"}`;

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal plugins-window">
        <div className="panel-title">
          🧩 Plugins
          <div className="spacer" />
          <button onClick={onHelp} title="How plugins work">? Guide</button>
          <button onClick={onClose}>Close</button>
        </div>
        <div className="modal-body">
          <h4>In this project</h4>
          {!installed.length && <p className="hint">No plugins yet. Add an official one below, or make your own.</p>}
          {installed.map((p) => (
            <div key={p.id} className="plugin-row">
              <label title={p.enabled ? "On: the game loads it" : "Off: the game skips it"}>
                <input type="checkbox" checked={p.enabled} disabled={busy} onChange={(e) => run(() => onToggle(p.id, e.target.checked))} />
              </label>
              <div className="plugin-info">
                <b>{p.name}</b> <span className="hint">{p.version}{p.author ? ` · ${p.author}` : ""}</span>
                {p.description && <div className="hint">{p.description}</div>}
              </div>
              {newer(p) && (
                <button
                  disabled={busy}
                  title="Put the newer version in this project. Your copy is kept in .plugin-backups"
                  onClick={() => confirm(`Update ${p.name} from ${p.version} to ${newer(p)!.version}? If you changed its code, those changes won't be in the new version, but your old copy is kept in the project's .plugin-backups folder.`) && run(() => onUpdate(p.id))}
                >
                  Update to {newer(p)!.version}
                </button>
              )}
              <button onClick={() => onEdit(mainFile(p))} title="Open its code: it's yours to change">Edit</button>
            </div>
          ))}
          {(plugins?.problems ?? []).map((m) => (
            <p key={m} className="plugin-problem">⚠ {m}</p>
          ))}

          <h4>Official plugins</h4>
          {!library.length && <p className="hint">You have them all.</p>}
          {library.map((p) => (
            <div key={p.id} className="plugin-row">
              <div className="plugin-info">
                <b>{p.name}</b> <span className="hint">{p.version}</span>
                {p.description && <div className="hint">{p.description}</div>}
              </div>
              <button disabled={busy} onClick={() => run(async () => { await onAdd(p.id); await onToggle(p.id, true); })} title="Copy it into this project and turn it on">
                Add
              </button>
            </div>
          ))}

          <h4>Make your own</h4>
          <div className="plugin-row">
            <input placeholder="Plugin name, e.g. Weather" value={name} onChange={(e) => setName(e.target.value)} />
            <input placeholder="Your name (optional)" value={author} onChange={(e) => setAuthor(e.target.value)} />
            <button disabled={busy || !name.trim()} onClick={() => run(async () => { await onNew(name.trim(), author.trim()); setName(""); })}>
              New plugin
            </button>
          </div>
          <p className="hint">A new plugin comes with a working node type written in Silk and a Help page. Changes to a plugin's code apply when you turn it off and on, or reopen the project.</p>
        </div>
      </div>
    </div>
  );
}
