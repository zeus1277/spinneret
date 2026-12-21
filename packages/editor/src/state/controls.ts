/** Controls in the Input Map: where actions are used in scripts, and adding "on press <action>:" handlers. */
import type { InputMap } from "@engine/runtime";

export type Handler = { path: string; line: number; text: string };

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Every line of a script that reacts to an action: Silk hooks and checks, and TypeScript Input calls. */
export function findHandlers(files: Record<string, string>, action: string): Handler[] {
  const a = escape(action);
  const name = /^\w+$/.test(action) ? `(?:${a}|"${a}")` : `"${a}"`;
  const patterns = [
    new RegExp(`^\\s*on\\s+(?:press|release|hold)\\s+${name}\\s*:`),
    // pressed("jump"), just_pressed, axis("left", "right"), Input.isActionPressed("jump"), getAxis(…)…
    new RegExp(`["']${a}["']`),
  ];
  const out: Handler[] = [];
  for (const [path, text] of Object.entries(files)) {
    const silk = path.endsWith(".silk");
    text.split("\n").forEach((line, i) => {
      const hook = patterns[0].test(line);
      const call = patterns[1].test(line) && (silk ? /\b(pressed|just_pressed|just_released|axis)\s*\(/ : /\bInput\.\w+\s*\(/).test(line);
      if (hook || call) out.push({ path, line: i + 1, text: line.trim() });
    });
  }
  return out;
}

/** The functions defined in a Silk script. */
export function defsIn(silk: string): string[] {
  return [...silk.matchAll(/^def\s+([A-Za-z_]\w*)\s*\(/gm)].map((m) => m[1]);
}

/**
 * Add `on press <action>:` (or release / hold) to a Silk script, calling `fn`. If the script has no function
 * with that name, an empty one is added to fill in. Returns the new text and the line of the hook.
 */
export function addHandler(silk: string, action: string, when: "press" | "release" | "hold", fn: string): { text: string; line: number } {
  const label = /^[A-Za-z_]\w*$/.test(action) ? action : JSON.stringify(action);
  let text = silk.replace(/\s*$/, "\n");
  text += `\non ${when} ${label}:\n    ${fn}()\n`;
  const line = text.split("\n").length - 2;
  if (!defsIn(silk).includes(fn)) text += `\ndef ${fn}():\n    pass  # what happens when you ${when} ${action}\n`;
  return { text, line };
}

/** Other actions that already use this key or button. */
export function bindingUsedBy(input: InputMap, binding: string, except: string): string[] {
  return Object.entries(input)
    .filter(([action, list]) => action !== except && list.includes(binding))
    .map(([action]) => action);
}
