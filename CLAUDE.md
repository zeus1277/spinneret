# Spinneret — working rules

## Help must stay in step with the engine (Zeus's rule)

Every change to the engine (`packages/runtime`) or the script library **must update the editor's Help in the same change**:

- New or changed node types and properties → `packages/editor/src/help/reference.ts`.
- New or changed functions, signals or APIs → their reference entry (methods/signals/example).
- New features → at least one "How do I…" recipe in `packages/editor/src/help/howto/*.md` (with `<!-- keywords: … -->`), and guide updates where they fit.
- Something that was "Not yet" in Help and now works → replace the "Not yet" text with the real recipe.

Tests enforce this (`npm test`):

- every node type and Inspector property has a reference entry;
- every value exported by `@engine/runtime` is documented, or listed as engine plumbing in `packages/editor/src/help/internal.ts` with a reason;
- every Help code example imports and calls only things that exist;
- every `help:` link resolves.

## Running

- `npm install`, then `npm run dev` (editor) and `npm test` (everything).
- Examples live in `examples/`; `scripts/pixelhop.test.ts` plays Pixel Hop end to end and `scripts/isocamp.test.ts` plays Iso Camp (isometric).
- 2D is the main focus; 3D must keep working. No new npm packages without asking Zeus first.

## Desktop app releases

- The desktop app (Tauri) lives in `desktop/`. `npm run desktop` runs it locally; `node desktop/stage.mjs` gathers what it ships.
- When a milestone is pushed to `main`, make a release so Zeus's desktop app offers the update: `npm run release <next version> -- "What's new"`, then push to `main`. GitHub Actions (`.github/workflows/release.yml`) builds the Windows and Mac installers.
- The update-signing private key is the repo secret `TAURI_SIGNING_PRIVATE_KEY`. Never commit it. If it's lost, existing apps can't take updates until reinstalled.
- Anything the editor needs at run time must be shipped by `desktop/stage.mjs` (new folders, new run-time packages).

## Zeus's game is not in this repo

Voxel Valley (Zeus's voxel game) lives only in its own repo, zeus1277/voxel-world. Game changes (its scripts, scenes, blocks.json, content, the copies of plugins inside it) go there and nowhere else. Only engine features (runtime, editor, Silk, plugins that any game could use) come into this repo.
