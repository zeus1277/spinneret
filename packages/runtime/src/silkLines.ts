/**
 * Silk scripts are compiled to JavaScript. Each compiled module brings a line map (__silkLines), so errors
 * can say "scripts/player.silk line 12" instead of a line of generated code.
 */
const maps = new Map<string, number[]>();

/** The script loader calls this with a compiled Silk module's line map. */
export function registerSilkLines(scriptPath: string, lines: number[]): void {
  maps.set(scriptPath, lines);
}

/** Where in a Silk script an error happened (from its stack), or null. */
export function silkLocation(error: unknown, scriptPath: string): { file: string; line: number } | null {
  if (!scriptPath.endsWith(".silk")) return null;
  const lines = maps.get(scriptPath);
  const stack = String((error as { stack?: string })?.stack ?? "");
  const base = scriptPath.split("/").pop()!.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = new RegExp(`${base}(?:\\?[^:\\s)]*)?:(\\d+):\\d+`).exec(stack);
  if (!m || !lines) return null;
  const gen = Number(m[1]);
  const line = lines[gen - 1] ?? lines[lines.length - 1];
  return line ? { file: scriptPath, line } : null;
}
