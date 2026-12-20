/// <reference types="node" />
/**
 * Every TypeScript example in Help also shows in Silk. This converts them (with tsToSilk), checks each
 * Silk version compiles, and keeps src/help/silkExamples.json current.
 * Refresh it with: UPDATE_SILK=1 npx vitest run test/silkExamples.test.ts
 */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { compile } from "@engine/silk";
import { helpPages } from "../src/help";
import { exampleKey } from "../src/help/silkExamples";
import { tsToSilk, Unsupported } from "./tsToSilk";

const FILE = path.resolve(__dirname, "../src/help/silkExamples.json");

/** A snippet isn't a whole script: put its functions at the top and its other lines in "on start". */
export function asScript(silk: string): string {
  if (/^extends /m.test(silk)) return silk;
  const top: string[] = [];
  const start: string[] = [];
  let inDef = false;
  for (const l of silk.split("\n")) {
    const topLevel = /^(def|var|every|on|signal) /.test(l) || (!inDef && /^#/.test(l));
    if (topLevel || (inDef && (/^\s/.test(l) || !l.trim()))) {
      inDef = /^(def|every|on) /.test(l) || (inDef && (/^\s/.test(l) || !l.trim()));
      top.push(l);
    } else {
      inDef = false;
      start.push("    " + l);
    }
  }
  const body = start.filter((l) => l.trim() && !l.trim().startsWith("#"));
  return `extends Node\n${top.join("\n")}\n${body.length ? "on start:\n" + start.join("\n") + "\n" : ""}`;
}

function convertAll() {
  const out: Record<string, string> = {};
  const failures: string[] = [];
  for (const p of helpPages()) {
    for (const block of p.body.matchAll(/```ts\n([\s\S]*?)```/g)) {
      const code = block[1];
      // A plugin's main module is TypeScript by design (it declares node classes); no Silk tab for those.
      if (code.includes("definePlugin(")) continue;
      try {
        out[exampleKey(code)] = tsToSilk(code);
      } catch (e) {
        if (e instanceof Unsupported) failures.push(`${p.id}: ${e.message}`);
        else throw e;
      }
    }
  }
  return { out, failures };
}

describe("Silk written in Help", () => {
  it("every silk block compiles as it stands", () => {
    const problems: string[] = [];
    for (const p of helpPages())
      for (const block of p.body.matchAll(/```silk\n([\s\S]*?)```/g)) {
        const r = compile(asScript(block[1]), { file: "help.silk" });
        if (r.errors.length) problems.push(`${p.id}: line ${r.errors[0].line}: ${r.errors[0].message}`);
      }
    expect(problems).toEqual([]);
  });
});

describe("Help examples in Silk", () => {
  const { out, failures } = convertAll();

  it("every TypeScript example converts", () => {
    expect(failures).toEqual([]);
  });

  it("every Silk example compiles", () => {
    const problems: string[] = [];
    for (const [key, silk] of Object.entries(out)) {
      const whole = /^extends /m.test(silk);
      const r = compile(asScript(silk), { file: "example.silk", lenient: !whole });
      if (r.errors.length) problems.push(`${key}: line ${r.errors[0].line}: ${r.errors[0].message}\n${asScript(silk)}`);
    }
    expect(problems).toEqual([]);
  });

  it("the shipped Silk examples are current (UPDATE_SILK=1 to refresh)", () => {
    const text = JSON.stringify(Object.fromEntries(Object.entries(out).sort()), null, 1) + "\n";
    if (process.env.UPDATE_SILK) fs.writeFileSync(FILE, text);
    expect(fs.existsSync(FILE) ? fs.readFileSync(FILE, "utf8") : "").toBe(text);
  });
});
