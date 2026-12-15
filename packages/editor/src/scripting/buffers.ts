/**
 * Open script buffers, kept outside React so Play can save them all first.
 * Monaco-free on purpose: the play page must not pull in the code editor.
 */
export type ScriptBuffer = {
  getText(): string;
  markSaved(): void;
  isDirty(): boolean;
  /** Editors that save more than one file (e.g. the pixel editor) save themselves. */
  save?(): Promise<void>;
};

const buffers = new Map<string, ScriptBuffer>();

export function registerBuffer(path: string, buffer: ScriptBuffer) {
  buffers.set(path, buffer);
}

export function unregisterBuffer(path: string) {
  buffers.delete(path);
}

/** Save every script with unsaved changes. */
export async function saveAllScripts(write: (path: string, text: string) => Promise<void>) {
  for (const [path, b] of buffers) {
    if (!b.isDirty()) continue;
    if (b.save) await b.save();
    else await write(path, b.getText());
    b.markSaved();
  }
}

export async function saveScript(path: string, write: (path: string, text: string) => Promise<void>) {
  const b = buffers.get(path);
  if (!b) return;
  await write(path, b.getText());
  b.markSaved();
}
