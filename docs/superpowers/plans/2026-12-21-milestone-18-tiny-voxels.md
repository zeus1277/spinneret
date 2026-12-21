# Milestone 18 — Tiny-voxel world, shape tools, blueprints: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** A Lay of the Land–style world of 0.25 m voxels with shape tools and blueprints, as the official Voxel World plugin, plus Voxel Valley rebuilt on it.
**Spec:** docs/superpowers/specs/2026-12-21-m18-tiny-voxels-design.md
## Global Constraints
- No new npm packages.
- Help is updated with every change.
- 2D and the M17 Voxel Terrain plugin keep working.
## Review Focus
- An edit on a chunk border redraws the neighbour too (no holes in the faces).
- Bedrock can't be removed by any tool or blueprint.
- A blueprint rotated by 1–3 turns keeps its shape and size (it swaps width and depth).
- The player can't place voxels inside their own body.
- Save/load restores edits made in chunks that have since been unloaded.

### Task 1: Voxel data + generator (`plugins/voxel-world/grid.ts`): materials, chunks, biomes, caves, bedrock, get/set, apply lists, save/load; tests
### Task 2: Greedy mesher with corner shading (`mesher.ts`): culling across chunks, merging, AO; tests
### Task 3: Shapes + blueprints (`shapes.ts`, `blueprint.ts`): pure voxel lists, capture/rotate/RLE; tests
### Task 4: VoxelWorld node (`main.ts`): chunk streaming, colliders, DDA aim, ghost previews, Silk API, plugin.json, Help; tests
### Task 5: Voxel Valley on Voxel World (Silk tool bar) + e2e + Help recipe + browser check + review + push
