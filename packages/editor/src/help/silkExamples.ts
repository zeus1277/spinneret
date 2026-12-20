/** Silk versions of the Help examples (generated from the TypeScript ones by test/silkExamples.test.ts). */
import examples from "./silkExamples.json";

/** A short, stable key for an example's code. */
export function exampleKey(code: string): string {
  let h = 0x811c9dc5;
  for (const ch of code.trim()) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

/** The Silk version of a TypeScript example, if there is one. */
export function silkFor(tsCode: string): string | null {
  return (examples as Record<string, string>)[exampleKey(tsCode)] ?? null;
}
