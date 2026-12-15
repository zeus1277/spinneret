import { useEffect, useState } from "react";
import { GAMEPAD_BUTTONS, type InputMap } from "@engine/runtime";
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

type Props = { input: InputMap; onChange(next: InputMap): void; onClose(): void };

/** Project Settings → Input Map: name your actions and choose which keys/buttons trigger them. */
export function ProjectSettings({ input, onChange, onClose }: Props) {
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
          ⚙ Project Settings — Input Map
          <div className="spacer" />
          <button onClick={onClose}>Done</button>
        </div>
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
      </div>
    </div>
  );
}
