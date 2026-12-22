import { isScriptFile } from "../scripting/silk";
import { useEffect, useState } from "react";
import { GAMEPAD_BUTTONS, type Autoload, type InputMap } from "@engine/runtime";
import { addAutoload, autoloadNameFor, moveAutoload, removeAutoload, renameAutoload } from "../state/autoload";
import { addAction, addBinding, bindingLabel, removeAction, removeBinding, renameAction } from "../state/inputMap";
import { addHandler, bindingUsedBy, defsIn, findHandlers } from "../state/controls";

const MOUSE = ["Mouse:Left", "Mouse:Middle", "Mouse:Right"];

/** Wait for the next key, mouse button or gamepad press and report it as a binding. */
function useBindingCapture(active: boolean, onCapture: (binding: string | null) => void) {
  useEffect(() => {
    if (!active) return;
    let frame = 0;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      onCapture(e.code === "Escape" ? null : e.code);
    };
    const onMouse = (e: MouseEvent) => {
      if ((e.target as HTMLElement).closest(".capture-cancel")) return;
      e.preventDefault();
      onCapture(MOUSE[e.button] ?? null);
    };
    const pollPads = () => {
      for (const pad of navigator.getGamepads?.() ?? []) {
        if (!pad) continue;
        const i = pad.buttons.findIndex((b) => b.pressed);
        if (i >= 0 && GAMEPAD_BUTTONS[i]) return onCapture(`Gamepad:${GAMEPAD_BUTTONS[i]}`);
        const [x = 0, y = 0] = pad.axes;
        if (x < -0.6) return onCapture("Gamepad:LeftStickLeft");
        if (x > 0.6) return onCapture("Gamepad:LeftStickRight");
        if (y < -0.6) return onCapture("Gamepad:LeftStickUp");
        if (y > 0.6) return onCapture("Gamepad:LeftStickDown");
      }
      frame = requestAnimationFrame(pollPads);
    };
    window.addEventListener("keydown", onKey, true);
    // Defer so the click that started listening doesn't count.
    const t = setTimeout(() => window.addEventListener("mousedown", onMouse, true), 0);
    frame = requestAnimationFrame(pollPads);
    return () => {
      clearTimeout(t);
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("mousedown", onMouse, true);
    };
  }, [active]);
}

type Props = {
  input: InputMap;
  onChange(next: InputMap): void;
  onClose(): void;
  autoload: Autoload[];
  onAutoload(next: Autoload[]): void;
  mainScene: string;
  onMainScene(path: string): void;
  /** The game's look: a theme file (.json) and its own CSS files. */
  theme?: string;
  styles?: string[];
  onLook?(theme: string, styles: string[]): void;
  files: string[];
  initialTab?: "input" | "autoload" | "general";
  /** For "what uses this action" and adding handlers to scripts. */
  readText?(path: string): Promise<string>;
  writeText?(path: string, text: string): Promise<void>;
  /** Open a script at a line. */
  openAt?(path: string, line: number): void;
};

/** A theme to start from: every UI node in one look. */
const STARTER_THEME = {
  Control: { font: "system-ui" },
  Button: { background: "#2a3a5a", textColor: "#ffffff", radius: 8, padding: 10, borderColor: "#ffffff40", shadow: "soft" },
  Label: { textColor: "#ffffff" },
  Panel: { radius: 10 },
  ".title": { fontSize: 32, bold: true },
  ".danger": { background: "#a83232" },
};

const SILK_CONTROLS = `# Controls in code (advanced). This runs for the whole game (it's an autoload).
# The Input Map (Project → Input Map) sets the keys; here you can change them while the game runs,
# for example from a "rebind keys" menu, and keep the player's choice.
extends Node

on start:
    Input.load_bindings()  # the keys the player chose last time, if any

# Ask the player to press a key for an action, and use it from now on.
def rebind(action):
    key = await Input.capture_next_input()
    if key:
        Input.set_bindings(action, [key])
        Input.save_bindings()

# What to show on a button: "Space", "Left click", "A button"…
def label_for(action):
    names = []
    for b in Input.get_bindings(action):
        names.push(Input.binding_label(b))
    return names.join(" / ")
`;

/** One action's scripts: where it's used, and "+ Do something" to add an "on press" to a script. */
function ActionUses(props: {
  action: string;
  texts: Record<string, string>;
  openAt?(path: string, line: number): void;
  onAdd(path: string, when: "press" | "release" | "hold", fn: string): void;
}) {
  const { action, texts } = props;
  const [open, setOpen] = useState(false);
  const silkFiles = Object.keys(texts).filter((f) => f.endsWith(".silk") && !f.startsWith("plugins/"));
  const [script, setScript] = useState(silkFiles[0] ?? "");
  const [when, setWhen] = useState<"press" | "release" | "hold">("press");
  const defs = script ? defsIn(texts[script] ?? "") : [];
  const [fn, setFn] = useState("");
  const uses = findHandlers(texts, action);
  return (
    <div className="action-uses">
      {uses.map((u) => (
        <span key={u.path + u.line} className="use-link" title={u.text} onClick={() => props.openAt?.(u.path, u.line)}>
          {u.path.split("/").pop()} line {u.line}
        </span>
      ))}
      {!uses.length && <span className="hint small">No script uses it yet.</span>}
      {!open ? (
        <button className="small" disabled={!silkFiles.length} title={silkFiles.length ? "Pick a script and what it does" : "Make a Silk script first"} onClick={() => setOpen(true)}>
          ＋ Do something
        </button>
      ) : (
        <span className="do-something">
          on
          <select value={when} onChange={(e) => setWhen(e.target.value as typeof when)}>
            <option value="press">press</option>
            <option value="release">release</option>
            <option value="hold">hold</option>
          </select>
          in
          <select value={script} onChange={(e) => setScript(e.target.value)}>
            {silkFiles.map((f) => (
              <option key={f} value={f}>
                {f.replace(/^scripts\//, "")}
              </option>
            ))}
          </select>
          call
          <input list={`defs-${action}`} placeholder={defs[0] ?? "jump"} value={fn} onChange={(e) => setFn(e.target.value)} />
          <datalist id={`defs-${action}`}>
            {defs.map((d) => (
              <option key={d} value={d} />
            ))}
          </datalist>
          <button
            className="small"
            disabled={!script}
            onClick={() => {
              const name = (fn || defs[0] || action).trim().replace(/\W+/g, "_");
              props.onAdd(script, when, name);
              setOpen(false);
              setFn("");
            }}
          >
            Add
          </button>
          <span className="x capture-cancel" onClick={() => setOpen(false)}>
            cancel
          </span>
        </span>
      )}
    </div>
  );
}

/** Project Settings → Input Map: name your actions and choose which keys/buttons trigger them. */
export function ProjectSettings({ input, onChange, onClose, autoload, onAutoload, mainScene, onMainScene, theme = "", styles = [], onLook, files, initialTab, readText, writeText, openAt }: Props) {
  const [tab, setTab] = useState<"input" | "autoload" | "general">(initialTab ?? "input");
  const [listening, setListening] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [shared, setShared] = useState<string | null>(null);
  const [texts, setTexts] = useState<Record<string, string>>({});
  const scriptFiles = files.filter((f) => /\.(silk|ts)$/.test(f) && !f.endsWith(".d.ts"));
  const loadTexts = async () => {
    if (!readText) return;
    const out: Record<string, string> = {};
    for (const f of scriptFiles) out[f] = await readText(f).catch(() => "");
    setTexts(out);
  };
  useEffect(() => {
    void loadTexts();
  }, [files.join("|")]);

  useBindingCapture(listening !== null, (binding) => {
    if (binding && listening) {
      const others = bindingUsedBy(input, binding, listening);
      setShared(others.length ? `${bindingLabel(binding)} also does: ${others.join(", ")}. Both actions happen when it's pressed.` : null);
      onChange(addBinding(input, listening, binding));
    }
    setListening(null);
  });

  const addTo = async (path: string, action: string, when: "press" | "release" | "hold", fn: string) => {
    if (!readText || !writeText) return;
    const r = addHandler(await readText(path), action, when, fn);
    await writeText(path, r.text);
    await loadTexts();
    openAt?.(path, r.line);
  };
  const advanced = async () => {
    if (!readText || !writeText) return;
    const path = "scripts/controls.silk";
    if (!files.includes(path)) await writeText(path, SILK_CONTROLS);
    if (!autoload.some((a) => a.path === path)) onAutoload([...autoload, { name: "Controls", path }]);
    openAt?.(path, 1);
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && !listening && onClose()}>
      <div className="modal">
        <div className="panel-title">
          ⚙ Project Settings
          <div className="settings-tabs">
            {(
              [
                ["input", "Input Map"],
                ["autoload", "Autoload"],
                ["general", "General"],
              ] as const
            ).map(([id, label]) => (
              <button key={id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>
                {label}
              </button>
            ))}
          </div>
          <div className="spacer" />
          <button onClick={onClose}>Done</button>
        </div>
        {tab === "autoload" && <AutoloadTab list={autoload} onChange={onAutoload} files={files} />}
        {tab === "general" && (
          <div className="modal-body">
            <div className="prop">
              <span>Main scene</span>
              <select value={mainScene} onChange={(e) => onMainScene(e.target.value)}>
                {files
                  .filter((f) => f.endsWith(".scene.json"))
                  .map((f) => (
                    <option key={f}>{f}</option>
                  ))}
              </select>
            </div>
            <p className="hint">▶ Play (F5) and exported games start here. “Play scene” (F6) runs the scene you're editing.</p>
            <h4>Look</h4>
            <div className="prop">
              <span>Theme</span>
              <select value={theme} onChange={(e) => onLook?.(e.target.value, styles)}>
                <option value="">none</option>
                {files
                  .filter((f) => f.endsWith(".json") && !f.endsWith(".scene.json") && f !== "project.json")
                  .map((f) => (
                    <option key={f}>{f}</option>
                  ))}
              </select>
              <button
                className="small"
                disabled={!writeText || files.includes("theme.json")}
                title="Make a theme.json to start from"
                onClick={async () => {
                  await writeText?.("theme.json", JSON.stringify(STARTER_THEME, null, 2) + "\n");
                  onLook?.("theme.json", styles);
                }}
              >
                ＋ New theme
              </button>
            </div>
            <p className="hint">A theme styles every button, label and panel in the game at once. See Help → “How do I make a theme for my whole game?”</p>
            <div className="prop">
              <span>Your own CSS</span>
              <div>
                {files
                  .filter((f) => f.endsWith(".css"))
                  .map((f) => (
                    <label key={f} className="check">
                      <input type="checkbox" checked={styles.includes(f)} onChange={(e) => onLook?.(theme, e.target.checked ? [...styles, f] : styles.filter((x) => x !== f))} /> {f}
                    </label>
                  ))}
                {!files.some((f) => f.endsWith(".css")) && <span className="hint small">No .css files in the project yet.</span>}
              </div>
            </div>
          </div>
        )}
        {tab === "input" && (
        <div className="modal-body">
          <p className="hint">
            Name an action, then add the keys, mouse buttons or gamepad buttons that trigger it. Then press <b>＋ Do something</b> to pick a script and the function it runs, or write it yourself in Silk: <code>on press jump:</code>
          </p>
          <p className="hint">
            <button className="small" onClick={() => void advanced()} disabled={!writeText} title="Change controls while the game runs (a rebind-keys menu)">
              Advanced: controls in code
            </button>{" "}
            For letting players change keys in the game.
          </p>
          {shared && <p className="plugin-problem">⚠ {shared}</p>}
          <form
            className="add-action"
            onSubmit={(e) => {
              e.preventDefault();
              onChange(addAction(input, newName));
              setNewName("");
            }}
          >
            <input placeholder="new action name, e.g. shoot" value={newName} onChange={(e) => setNewName(e.target.value)} />
            <button type="submit">＋ Add action</button>
          </form>
          {Object.entries(input).map(([action, bindings]) => (
            <div className="action-row" key={action}>
              <input
                className="action-name"
                defaultValue={action}
                onBlur={(e) => {
                  const next = renameAction(input, action, e.target.value);
                  if (next === input) e.target.value = action;
                  else onChange(next);
                }}
              />
              <div className="bindings">
                {bindings.map((b) => (
                  <span className="chip" key={b} title={b}>
                    {bindingLabel(b)}
                    <span className="x" title="Remove" onClick={() => onChange(removeBinding(input, action, b))}>
                      ×
                    </span>
                  </span>
                ))}
                {listening === action ? (
                  <span className="chip listening">
                    Press a key, click, or press a gamepad button…{" "}
                    <span className="x capture-cancel" onClick={() => setListening(null)}>
                      cancel
                    </span>
                  </span>
                ) : (
                  <button className="small" onClick={() => setListening(action)}>
                    ＋ Add input
                  </button>
                )}
              </div>
              <button className="small" title="Delete action" onClick={() => onChange(removeAction(input, action))}>
                🗑
              </button>
              <ActionUses action={action} texts={texts} openAt={openAt} onAdd={(path, when, fn) => void addTo(path, action, when, fn)} />
            </div>
          ))}
        </div>
        )}
      </div>
    </div>
  );
}

/** Scripts or scenes that are always loaded, whatever scene is running (score keepers, music, menus). */
function AutoloadTab({ list, onChange, files }: { list: Autoload[]; onChange(next: Autoload[]): void; files: string[] }) {
  const choices = files.filter((f) => isScriptFile(f) || f.endsWith(".scene.json"));
  const [path, setPath] = useState("");
  const [name, setName] = useState("");
  return (
    <div className="modal-body">
      <p className="hint">
        Autoloads stay alive while scenes change, so they're the place for things like score, settings or music. Scripts reach them
        with <code>Game.autoload&lt;Global&gt;("Global")</code> or <code>getNode("/root/Global")</code>.
      </p>
      <form
        className="add-action"
        onSubmit={(e) => {
          e.preventDefault();
          const next = addAutoload(list, name, path);
          if (next === list) return alert("Pick a script or scene, and a name made of letters, digits or _ that isn't used yet.");
          onChange(next);
          setPath("");
          setName("");
        }}
      >
        <select
          value={path}
          onChange={(e) => {
            setPath(e.target.value);
            if (!name) setName(autoloadNameFor(e.target.value));
          }}
        >
          <option value="">Pick a script or scene…</option>
          {choices.map((f) => (
            <option key={f}>{f}</option>
          ))}
        </select>
        <input placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
        <button type="submit">＋ Add</button>
      </form>
      {list.length === 0 && <p className="hint">No autoloads yet.</p>}
      {list.map((a, i) => (
        <div className="action-row" key={a.name + i}>
          <input
            className="action-name"
            defaultValue={a.name}
            onBlur={(e) => {
              const next = renameAutoload(list, i, e.target.value);
              if (next === list) e.target.value = a.name;
              else onChange(next);
            }}
          />
          <span className="hint small autoload-path">
            {a.path}
            {!files.includes(a.path) && <span className="warn"> (missing)</span>}
          </span>
          <button className="small" title="Load earlier" disabled={i === 0} onClick={() => onChange(moveAutoload(list, i, -1))}>
            ↑
          </button>
          <button className="small" title="Load later" disabled={i === list.length - 1} onClick={() => onChange(moveAutoload(list, i, 1))}>
            ↓
          </button>
          <button className="small" title="Remove" onClick={() => onChange(removeAutoload(list, i))}>
            🗑
          </button>
        </div>
      ))}
    </div>
  );
}
