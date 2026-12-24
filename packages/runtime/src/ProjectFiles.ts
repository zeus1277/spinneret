/**
 * The game's own project files, while it's played from the editor (Play, or the desktop app). A game can read and
 * save files in its project folder: a level editor saving levels, a building saved as a design… An exported game
 * has no project folder, so there `canWrite` is false and writing throws.
 */
export type ProjectFileBackend = {
  readText(path: string): Promise<string | null>;
  writeText(path: string, text: string): Promise<void>;
};

let backend: ProjectFileBackend | null = null;

export const ProjectFiles = {
  /** Can the game save files into its project right now (played from the editor)? */
  get canWrite(): boolean {
    return backend !== null;
  },
  /** A file of the project as text (a path inside the project, like "buildings/cottage.json"), or null if it isn't there. */
  async readText(path: string): Promise<string | null> {
    if (!backend) return null;
    return backend.readText(cleanPath(path));
  },
  /** Save a file into the project (folders are made as needed). Only while played from the editor. */
  async writeText(path: string, text: string): Promise<void> {
    if (!backend) throw new Error("ProjectFiles: the game can only save project files while it's played from the editor.");
    await backend.writeText(cleanPath(path), String(text));
  },
  /** (Engine plumbing) Where files go: the editor sets this when it plays a game. null turns writing off. */
  setBackend(b: ProjectFileBackend | null): void {
    backend = b;
  },
};

function cleanPath(p: string): string {
  const s = String(p).replace(/\\/g, "/").replace(/\/+/g, "/").replace(/^\//, "");
  if (!s || s.split("/").some((part) => part === "..")) throw new Error(`ProjectFiles: "${p}" isn't a path inside the project.`);
  return s;
}
