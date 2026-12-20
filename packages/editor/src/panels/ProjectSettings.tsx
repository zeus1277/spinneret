import { isScriptFile } from "../scripting/silk";
import { useEffect, useState } from "react";
import { GAMEPAD_BUTTONS, type Autoload, type InputMap } from "@engine/runtime";
import { addAutoload, autoloadNameFor, moveAutoload, removeAutoload, renameAutoload } from "../state/autoload";
import { addAction, addBinding, bindingLabel, removeAction, removeBinding, renameAction } from "../state/inputMap";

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
  files: string[];
};

/** Project Settings → Input Map: name your actions and choose which keys/buttons trigger them. */
export function ProjectSettings({ input, onChange, onClose, autoload, onAutoload, mainScene, onMainScene, files }: Props) {
  const [tab, setTab] = useState<"input" | "autoload" | "general">("input");
  const [listening, setListening] = useState<string | null>(null);
  const [newName, setNewName] = useState("");

  useBindingCapture(listening !== null, (binding) => {
    if (binding && listening) onChange(addBinding(input, listening, binding));
    setListening(null);
  });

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
          </div>
        )}
        {tab === "input" && (
        <div className="modal-body">
          <p className="hint">
            Name an action, then add the keys, mouse buttons or gamepad buttons that trigger it. Scripts use the name:{" "}
            <code>Input.isActionPressed("jump")</code>
          </p>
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
