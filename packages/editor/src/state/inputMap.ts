import type { InputMap } from "@engine/runtime";

/** Action names: lowercase words joined by underscores, like Godot. */
function cleanName(name: string): string {
  return name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}

export function addAction(map: InputMap, name: string): InputMap {
  const base = cleanName(name) || "new_action";
  let candidate = base;
  for (let n = 2; candidate in map; n++) candidate = `${base}_${n}`;
  return { ...map, [candidate]: [] };
}

export function removeAction(map: InputMap, name: string): InputMap {
  const next = { ...map };
  delete next[name];
  return next;
}

/** Rename keeping the action's place in the list; returns the same map if the new name is taken or empty. */
export function renameAction(map: InputMap, from: string, to: string): InputMap {
  const clean = cleanName(to);
  if (!clean || clean === from || clean in map) return map;
  return Object.fromEntries(Object.entries(map).map(([k, v]) => [k === from ? clean : k, v]));
}

export function addBinding(map: InputMap, action: string, binding: string): InputMap {
  const list = map[action] ?? [];
  if (list.includes(binding)) return map;
  return { ...map, [action]: [...list, binding] };
}

export function removeBinding(map: InputMap, action: string, binding: string): InputMap {
  return { ...map, [action]: (map[action] ?? []).filter((b) => b !== binding) };
}

const ARROWS: Record<string, string> = { Left: "←", Right: "→", Up: "↑", Down: "↓" };

/** How a binding is shown to people: "KeyW" → "W", "Gamepad:A" → "🎮 A". */
export function bindingLabel(binding: string): string {
  if (binding.startsWith("Gamepad:")) {
    const b = binding.slice(8);
    const stick = b.match(/^(Left|Right)Stick(Left|Right|Up|Down)$/);
    if (stick) return `🎮 ${stick[1]} Stick ${ARROWS[stick[2]]}`;
    return `🎮 ${ARROWS[b] ? `D-pad ${ARROWS[b]}` : b}`;
  }
  if (binding.startsWith("Mouse:")) return `🖱 ${binding.slice(6)}`;
  if (binding.startsWith("Key")) return binding.slice(3);
  if (binding.startsWith("Digit")) return binding.slice(5);
  if (binding.startsWith("Arrow")) return ARROWS[binding.slice(5)] ?? binding;
  return binding;
}
