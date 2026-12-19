# Milestone 9c — Extensive Help + search Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Help that answers "how do I…?" for everyday game-making, with a search where typing a word like `pause` brings up *everything* about it: recipes, guide sections, API members and node properties. Each result jumps straight to the right spot.

**Architecture:** Search indexes **sections** (each heading of each page), not whole pages. Pages can list `keywords:` (first line comment), and a synonym table widens queries ("freeze" finds pause). Multi-word queries must match every word. With no results, it suggests the closest known word. A new **How do I…** section of task-focused recipe pages (many short `## How do I …?` sections each) carries most of the new content. A test checks every code example against the real engine exports and API members.

**Tech Stack:** TypeScript, React 18, Vitest. No new packages.

## Global Constraints

- Every code example must use real engine APIs. Things the engine can't do yet are written as "Not yet" sections, so search still answers the question honestly.
- 2D first.

## Review Focus

1. "pause" → pause recipes, the processMode property, Game.paused and the UI guide's pause section all appear, recipes first.
2. A typo ("pasue") → "Did you mean pause?".
3. Two words ("save score") → only sections mentioning both (or synonyms of both).
4. Clicking a result scrolls to that heading and highlights the words.
5. A code example that imports something the engine doesn't export → test fails naming the page.

### Task 1: Moving static bodies follow their node (runtime)
StaticBody2D/3D whose node moved (by script or AnimationPlayer) update their physics body each step. Test: move a StaticBody2D floor sideways; a falling box lands where the floor now is. Commit.

### Task 2: Section search (editor `help/search.ts`)
`indexSections(pages)`, `searchSections(query)` → `{ page, heading, anchor, score, snippet }[]`, `suggest(query)`, synonyms, `keywords:` support, multi-word AND, rank: recipe heading > keywords > API member/property > heading > text. Tests for each Review Focus line. Commit.

### Task 3: "How do I…" recipes + example checker
Recipe pages: Game flow (pause, pause menu, restart, game over, menus, level select, fades) · Player movement (platformer, top-down, double jump, coyote time, dash, facing) · Camera (follow, limits, zoom, shake) · Combat & enemies (health, damage flash, invincibility, knockback, patrol, chase, shooting, spawning, hit effects) · World (coins, keys & doors, checkpoints, moving platforms, breakable blocks, hazards, teleporters, triggers) · UI & HUD (score, health bar, timer, popups, dialogue, buttons) · Audio (music across scenes, volume, sounds on events) · Saving (high score, progress, settings) · Timing & randomness (delays, cooldowns, random) · 3D (ball, follow camera, model animation, sky/shadows). Test: every ```ts block imports only real `@engine/runtime` exports, and every `Game.x` / `Input.x` / `SaveData.x` member exists. Commit.

### Task 4: Help window search UI
Results grouped by page with the matched heading, highlighted words, "Did you mean", quick-topic chips (pause, jump, save, camera, enemy, sound), click → page scrolled to the heading with matches highlighted; the nav gets a **How do I…** section. Browser check, README, push.
