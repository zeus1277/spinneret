# Milestone 17 — 3D basics and smooth voxel terrain: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** Zeus's 3D voxel game direction: "voxels instead of cubes" = smooth voxel terrain (dig and reshape hills, slopes, caves, down to bedrock) plus placed blocks for building, as an editable official plugin with a first-person Silk demo. (Tiny-voxel building and the chisel/prefab idea are Milestone 18.)
**Spec:** Zeus's answers (2026-12-21): look = "Both" (smooth terrain + tiny voxels; tiny voxels next milestone), packaging = "Plugin + demo". His game notes: Dirt Town-style shapeable smooth terrain, Minecraft-like layers with caves and unbreakable bedrock, players build with blocks, multiple materials.
## Global Constraints
- No new npm packages. Help updated with every change. 2D keeps working.
## Review Focus
- Editing terrain at a chunk border updates both chunks (no cracks).
- Digging can't go through bedrock.
- The player can't fall through freshly reshaped ground (the collider is rebuilt with the mesh).
- A raycast from the camera ignores the player's own body.
- Chunks far away are dropped from memory, but edits survive.

### Task 1: 3D basics — CharacterBody3D (slides, steps, floor), mesh colliders, Physics3D.raycast, Input.getMouseMotion/captureMouse, Noise.get3d/fbm3d; Help
### Task 2: Voxel Terrain plugin data: density + material chunks, generator (hills, layers, caves, bedrock), surface-nets mesher, dig/fill/paint brushes, blocks, save/load
### Task 3: VoxelTerrain node: chunk meshes and colliders around the follow node, edits rebuild neighbours, blocks drawn and solid, raycast helpers; plugin Help
### Task 4: Demo "Voxel Valley" (Silk, first person) + e2e + browser check + review + push
