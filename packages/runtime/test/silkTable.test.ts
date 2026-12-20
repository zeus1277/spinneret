/// <reference types="node" />
/**
 * Silk (the engine's own language) needs to know every node type's properties and methods, and every engine
 * global, to tell `velocity` from a typo. This builds that table from the real engine and checks the copy
 * in packages/silk is current. Update it with: UPDATE_SILK=1 npx vitest run test/silkTable.test.ts
 */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import * as runtime from "../src/index";
import { listNodeTypes, getNodeType } from "../src/registry";

const FILE = path.resolve(__dirname, "../../silk/src/engine.json");

function membersOf(cls: new () => object): string[] {
  const names = new Set<string>();
  const inst = new cls() as Record<string, unknown>;
  for (const k of Object.keys(inst)) names.add(k);
  for (let p = Object.getPrototypeOf(inst); p && p !== Object.prototype; p = Object.getPrototypeOf(p)) {
    for (const k of Object.getOwnPropertyNames(p)) if (k !== "constructor") names.add(k);
  }
  // Leading-underscore names are private, except the engine's own hooks (_ready, _process…).
  return [...names].filter((k) => !k.startsWith("_") || /^_(ready|process|physicsProcess|enterTree|exitTree|input)$/.test(k)).sort();
}

export function buildSilkTable() {
  const globals: Record<string, "class" | "value"> = {};
  for (const [k, v] of Object.entries(runtime)) {
    globals[k] = typeof v === "function" && /^[A-Z]/.test(k) && !!(v as { prototype?: unknown }).prototype ? "class" : "value";
  }
  const types: Record<string, { extends: string | null; members: string[] }> = {};
  for (const t of listNodeTypes()) {
    const cls = getNodeType(t)!;
    const parent = Object.getPrototypeOf(cls) as { typeName?: string };
    types[t] = { extends: parent?.typeName && parent.typeName !== t ? parent.typeName : null, members: membersOf(cls as unknown as new () => object) };
  }
  return { globals, types };
}

describe("Silk's engine table", () => {
  it("matches the engine (run with UPDATE_SILK=1 to refresh)", () => {
    const table = buildSilkTable();
    const text = JSON.stringify(table, null, 1) + "\n";
    if (process.env.UPDATE_SILK) fs.writeFileSync(FILE, text);
    expect(fs.existsSync(FILE) ? fs.readFileSync(FILE, "utf8") : "").toBe(text);
  });
});
