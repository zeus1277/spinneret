# Milestone 13 — Kite language + debugger Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** Kite (Python-style, plain-English hooks, compiles to JS) usable everywhere TypeScript is, Help in both languages, and a debugger.
**Spec:** docs/superpowers/specs/2026-12-20-milestone-13-kite-design.md

## Global Constraints
- No new npm packages (Monaco's bundled TypeScript may be used by dev tooling only). TypeScript scripts keep working unchanged.
- Help updated in the same commit as every change; `npm test` green after every task.

## Review Focus
- Errors: wrong indentation, missing colon, unknown name, unclosed string/bracket — a clear message with the Kite line.
- A local shadowing a node property; assigning to a node property (`velocity = …`).
- `every N seconds` while paused, and with several of them.
- Runtime errors in Kite point at the Kite line.
- Help: a TS example the converter can't handle doesn't silently lose its Kite tab.

### Task 1: Kite compiler (packages/kite)
Lexer (indentation), parser, code generator, source map, friendly errors with did-you-mean; member/global table generated from the runtime with a sync test. Extensive tests.
### Task 2: Running Kite
Vite plugin (dev server + export), runtime script errors mapped to Kite lines; a game test running real Kite scripts.
### Task 3: Editor support
Monaco language (highlighting, indentation, completions, live error markers); New Script picks Kite by default (TypeScript optional); `.kite` opens from the 📜 icon and FileSystem.
### Task 4: Help in both languages
TS→Kite converter (dev script, Monaco's TypeScript) → generated Kite examples kept in sync by a test; tabs on every example, choice remembered; every Kite example compiles; Kite guide.
### Task 5: Debugger
Game ↔ editor channel; Debugger panel: live scene tree + properties, pause/resume/step, Kite snapshot breakpoints from the code editor's gutter, clickable error lines.
### Task 6: Demo + review
Iso Camp scripts in Kite, end-to-end test, browser check, self-review, push and fast-forward main.
