# three-engine — working rules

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
