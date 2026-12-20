# Milestone 15 — Plugins and Block World: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** Editable plugins (folder + manifest, on/off, official library, New plugin) and an official Block World plugin (chunked isometric levels, dig, place, cutaway, darkness, save).
**Spec:** docs/superpowers/specs/2026-12-20-milestone-15-plugins-blockworld-design.md
## Global Constraints
- No new npm packages. Help updated with every change. 2D first; 3D keeps working.
## Review Focus
- A plugin whose code throws while loading: the game and editor still start, and the error names the plugin.
- Two plugins registering the same node type: the later one wins and a warning names both.
- Block World chunk edges: digging at x = 15/16 changes the right chunk; negative coordinates work.
- Unloading a chunk and coming back keeps edits.
- Breaking the block under a placed torch, or a torch at a chunk edge, doesn't leave a stray light.

### Task 1: Runtime plugin loading + CanvasModulate.enabled
### Task 2: Editor Plugins window, dev-server endpoints, loading in editor/play/export, plugin Help
### Task 3: Block World data: chunks, generation, blocks, hit/place/dig_down, save/load
### Task 4: Block World view: drawing near chunks, levels, cutaway, collision per level, darkness, torches, art, Help
### Task 5: Demo (Silk) + e2e + browser check + review + push + Mac copy
