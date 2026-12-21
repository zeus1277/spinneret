# Milestone 21 — Machines: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** A Machines plugin (kinetic networks with stress, sources, shafts and cogs, drill, mill, press, belt, chest) for Voxel World, plus Zeus's Voxel Valley updated on his Mac.
**Spec:** docs/superpowers/specs/2026-12-21-m21-machines-design.md
## Global Constraints
- No new npm packages.
- Help is updated with every change.
- Earlier milestones keep working.
- Voxel Valley is only written to Zeus's Mac, never to the engine repo.
## Review Focus
- Parts that only touch the wrong way (shaft ends sideways) don't connect.
- Removing a part splits a network correctly.
- No items are lost when an output has nowhere to go (the machine waits).
- Overstressed and jammed networks stop every machine on them.
- Save/load keeps parts, facing, chest contents and engine fuel.

### Task 1: parts catalog + network solver (connections, speed, direction, stress, jam) as pure code; tests
### Task 2: Machines node — placing/removing on the grid (voxels must be empty), drawing and turning, colliders, aim, sources (crank, water, engine fuel), drill/mill/press/belt/chest item flow, survival, save/load; tests; Help
### Task 3: Voxel Valley on the Mac — parts and machine recipes, a machine tool, network HUD; checked by compiling and playing it here from a copy
