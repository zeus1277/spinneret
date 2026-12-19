export type LogLevel = "log" | "warn" | "error";
export type LogEntry = { level: LogLevel; text: string; source: "game" | "editor"; time: number; count: number };

/** The BroadcastChannel the Play tab uses to send its console output to the editor. */
export const OUTPUT_CHANNEL = "engine-output";
export type OutputMessage = { level: LogLevel; text: string };

/** Lines for the Output panel. A line repeated right after itself bumps a counter instead of adding a row. */
export function createOutputLog(limit = 500) {
  let list: LogEntry[] = [];
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((fn) => fn());
  return {
    add(level: LogLevel, text: string, source: LogEntry["source"]) {
      const last = list[list.length - 1];
      if (last && last.text === text && last.level === level && last.source === source) {
        list = [...list.slice(0, -1), { ...last, count: last.count + 1, time: Date.now() }];
      } else {
        list = [...list, { level, text, source, time: Date.now(), count: 1 }];
        if (list.length > limit) list = list.slice(list.length - limit);
      }
      emit();
    },
    entries: () => list,
    clear() {
      list = [];
      emit();
    },
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

export type OutputLog = ReturnType<typeof createOutputLog>;

/** Turn console arguments into one line of text. */
export function formatArgs(args: unknown[]): string {
  return args
    .map((a) => {
      if (a instanceof Error) return a.stack ?? `${a.name}: ${a.message}`;
      if (typeof a === "string") return a;
      try {
        return JSON.stringify(a);
      } catch {
        return String(a);
      }
    })
    .join(" ");
}
