# Milestone 20 — Items, physical crafting, tool tiers: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** A physical Workbench plugin (items on a table, preview, craft animation, item drops), Voxel World survival (tool tiers, drops into the inventory, building from it, ores), and Voxel Valley's survival mode.
**Spec:** docs/superpowers/specs/2026-12-21-m20-physical-crafting-design.md
## Global Constraints
- No new npm packages.
- Help is updated with every change.
- 2D and M17–M19 keep working; creative mode is unchanged.
## Review Focus
- Items put on the table and taken back are never lost or duplicated, and the same goes for crafting.
- A recipe with leftover unrelated items on the table doesn't match.
- In survival you can't dig what your tools can't (bedrock never), and building never uses more than you have.
- A full inventory: what doesn't fit isn't silently deleted. Digging refuses voxels whose drops wouldn't fit.
- Pressing craft during the animation doesn't craft twice.

### Task 1: Workbench plugin — item models, ItemDrops, Workbench (put/take/match/preview/craft animation/looked_at); tests; Help
### Task 2: Voxel World survival — material tool tiers and drops, ores, inventory digging/building, blueprints need parts, material items; tests; Help
### Task 3: Voxel Valley survival (recipes, workbench, drops, HUD, creative toggle); e2e; Help recipe; browser check; review; push
