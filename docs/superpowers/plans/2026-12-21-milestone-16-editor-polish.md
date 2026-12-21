# Milestone 16 — Editor polish: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** The editor items Zeus asked for: sounds dragged onto animations, easy controller mapping (click a key, pick the script and function) with an advanced view, a full menu bar, a level-script button, and examples on the project screen.
**Spec:** Zeus's requests in conversation (voice): "a node system for audio, linking sounds to animation steps… you just drag it onto the spot"; "controller mapping: click the key, pick a script and its function, e.g. jump on space… an advanced controller mapping, which would take you to like a script page"; menus "File, Edit, Scene, Project, Plugins, Debug, View, Help"; the level script on the level node; examples listed (deferred from M14/M15).
## Global Constraints
- No new npm packages. Help updated with every change (tests enforce it). 2D first; 3D keeps working.
## Review Focus
- A sound key exactly at the loop point plays once per loop, not twice or never.
- Seeking or jumping the timeline doesn't fire every sound in between.
- Rebinding a key that another action already uses: the user is told, and both keep working.
- `on press jump:` in a script whose action doesn't exist: a clear compile-time or run-time message.
- Menu shortcuts don't fire while typing in the code editor or a text box.

### Task 1: Sounds on animations (AnimationPlayer sound tracks, AnimatedSprite2D frame sounds, playSound, drag-drop in the editor)
### Task 2: Silk `on press <action>:` / `on release <action>:` hooks; Controls window (click to bind keys, mouse, gamepad; handlers per action; add a handler to a script; Advanced: the code view)
### Task 3: Menu bar (File, Edit, Scene, Project, Plugins, Debug, View, Help) with shortcuts
### Task 4: Level script button; examples on the project screen; plugin icons
### Task 5: Review, browser check, push, Mac copy
