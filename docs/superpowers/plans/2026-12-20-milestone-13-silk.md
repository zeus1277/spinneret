# Milestone 13 — Silk language + debugger Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** Silk (Python-style, plain-English hooks, compiles to JS) usable everywhere TypeScript is, Help in both languages, and a debugger.
**Spec:** docs/superpowers/specs/2026-12-20-milestone-13-silk-design.md

## Global Constraints
- No new npm packages (Monaco's bundled TypeScript may be used by dev tooling only). TypeScript scripts keep working unchanged.
- Help updated in the same commit as every change; `npm test` green after every task.

## Review Focus
- Errors: wrong indentation, missing colon, unknown name, unclosed string/bracket — a clear message with the Silk line.
- A local shadowing a node property; assigning to a node property (`velocity = …`).
- `every N seconds` while paused, and with several of them.
- Runtime errors in Silk point at the Silk line.
- Help: a TS example the converter can't handle doesn't silently lose its Silk tab.

### Task 1: Silk compiler (packages/silk)
Lexer (indentation), parser, code generator, source map, friendly errors with did-you-mean; member/global table generated from the runtime with a sync test. Extensive tests.
### Task 2: Running Silk
Vite plugin (dev server + export), runtime script errors mapped to Silk lines; a game test running real Silk scripts.
### Task 3: Editor support
Monaco language (highlighting, indentation, completions, live error markers); New Script picks Silk by default (TypeScript optional); `.silk` opens from the 📜 icon and FileSystem.
### Task 4: Help in both languages
TS→Silk converter (dev script, Monaco's TypeScript) → generated Silk examples kept in sync by a test; tabs on every example, choice remembered; every Silk example compiles; Silk guide.
### Task 5: Debugger
Game ↔ editor channel; Debugger panel: live scene tree + properties, pause/resume/step, Silk snapshot breakpoints from the code editor's gutter, clickable error lines.
### Task 6: Demo + review
Iso Camp scripts in Silk, end-to-end test, browser check, self-review, push and fast-forward main.
