// Version control for Spinneret projects, on GitHub. Git itself is isomorphic-git (Git written in
// JavaScript), so nothing has to be installed. Runs in the editor's server.
//
// The words the editor shows: "Save to GitHub" = commit everything + push; "Get latest" = pull.
// When both computers changed the same file, nothing is overwritten: the file is listed as a
// conflict until the user picks which version to keep (resolve).
import fs from "node:fs";
import path from "node:path";
import git, { TREE } from "isomorphic-git";
import nodeHttp from "isomorphic-git/http/node";

export interface Account {
  token: string;
  login: string;
  name: string;
  email: string;
}

export type Change = "added" | "changed" | "deleted";

export interface Status {
  isRepo: boolean;
  branch?: string;
  remote?: string;
  changes: { path: string; change: Change }[];
  /** Files both computers changed, waiting for a choice (see resolve). */
  conflicts: string[];
  /** This computer has saves GitHub doesn't have yet (Save to GitHub sends them). */
  unsent: boolean;
}

export interface SaveResult {
  saved: boolean;
  nothingToSave?: boolean;
  conflicts: string[];
}

type Http = typeof nodeHttp;

/** What a "Get latest" left to decide: the GitHub commit, and the files both sides changed. */
interface Pending {
  theirs: string;
  files: string[];
  choices: Record<string, "mine" | "theirs">;
}

const DEFAULT_IGNORE = ".vite/\nnode_modules/\n.DS_Store\nThumbs.db\n";

/** The signed-in GitHub account, kept in a file only the user can read. */
export class AccountStore {
  constructor(private file: string) {}
  load(): Account | null {
    try {
      const a = JSON.parse(fs.readFileSync(this.file, "utf8"));
      return a && a.token ? (a as Account) : null;
    } catch {
      return null;
    }
  }
  save(a: Account) {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify(a), { mode: 0o600 });
    try {
      fs.chmodSync(this.file, 0o600);
    } catch {
      // Windows: the file is in the user's own folder
    }
  }
  clear() {
    fs.rmSync(this.file, { force: true });
  }
}

const auth = (a: Account) => () => ({ username: "x-access-token", password: a.token });
const who = (a: Account) => ({ name: a.name || a.login, email: a.email });
const pendingFile = (dir: string) => path.join(dir, ".git", "spinneret-pull.json");

function readPending(dir: string): Pending | null {
  try {
    return JSON.parse(fs.readFileSync(pendingFile(dir), "utf8"));
  } catch {
    return null;
  }
}

async function branchOf(dir: string) {
  return (await git.currentBranch({ fs, dir })) || "main";
}

async function changes(dir: string): Promise<Status["changes"]> {
  const rows = await git.statusMatrix({ fs, dir });
  const out: Status["changes"] = [];
  for (const [file, head, work] of rows) {
    if (head === 0 && work === 2) out.push({ path: file, change: "added" });
    else if (head === 1 && work === 0) out.push({ path: file, change: "deleted" });
    else if (head === 1 && work === 2) out.push({ path: file, change: "changed" });
  }
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

/** Commit everything that changed. Returns false when nothing did. */
async function commitAll(dir: string, message: string, a: Account): Promise<boolean> {
  const list = await changes(dir);
  if (!list.length) return false;
  for (const c of list) {
    if (c.change === "deleted") await git.remove({ fs, dir, filepath: c.path });
    else await git.add({ fs, dir, filepath: c.path });
  }
  await git.commit({ fs, dir, message, author: who(a) });
  return true;
}

/** True when this computer has commits GitHub doesn't (as of the last push or get latest). */
async function unsent(dir: string): Promise<boolean> {
  const branch = await branchOf(dir);
  const head = await git.resolveRef({ fs, dir, ref: "HEAD" }).catch(() => null);
  if (!head) return false;
  const remote = await git.resolveRef({ fs, dir, ref: `refs/remotes/origin/${branch}` }).catch(() => null);
  if (!remote) return true;
  if (remote === head) return false;
  return !(await git.isDescendent({ fs, dir, oid: remote, ancestor: head, depth: -1 }));
}

export async function status(dir: string): Promise<Status> {
  if (!fs.existsSync(path.join(dir, ".git"))) return { isRepo: false, changes: [], conflicts: [], unsent: false };
  const pending = readPending(dir);
  return {
    isRepo: true,
    branch: await branchOf(dir),
    remote: (await git.getConfig({ fs, dir, path: "remote.origin.url" })) ?? undefined,
    changes: await changes(dir),
    conflicts: pending ? pending.files.filter((f) => !pending.choices[f]) : [],
    unsent: await unsent(dir),
  };
}

/** Download a repo into `dir` (which must not exist yet, or be empty). */
export async function clone(dir: string, url: string, a: Account, http: Http = nodeHttp) {
  fs.mkdirSync(dir, { recursive: true });
  await git.clone({ fs, http, dir, url, onAuth: auth(a), singleBranch: true });
}

/** Put a project that isn't on GitHub yet into the (empty) repo at `url`. */
export async function publish(dir: string, url: string, a: Account, http: Http = nodeHttp) {
  if (!fs.existsSync(path.join(dir, ".git"))) await git.init({ fs, dir, defaultBranch: "main" });
  if (!fs.existsSync(path.join(dir, ".gitignore"))) fs.writeFileSync(path.join(dir, ".gitignore"), DEFAULT_IGNORE);
  await git.setConfig({ fs, dir, path: "remote.origin.url", value: url });
  await git.setConfig({ fs, dir, path: "remote.origin.fetch", value: "+refs/heads/*:refs/remotes/origin/*" });
  await commitAll(dir, "First save", a);
  const branch = await branchOf(dir);
  await git.push({ fs, http, dir, remote: "origin", ref: branch, onAuth: auth(a) });
  await git.setConfig({ fs, dir, path: `branch.${branch}.remote`, value: "origin" });
  await git.setConfig({ fs, dir, path: `branch.${branch}.merge`, value: `refs/heads/${branch}` });
}

/** Save to GitHub: commit what changed, push. If the other computer saved first, get that, then push. */
export async function save(dir: string, message: string, a: Account, http: Http = nodeHttp): Promise<SaveResult> {
  const waiting = (await status(dir)).conflicts;
  if (waiting.length) return { saved: false, conflicts: waiting };
  const hadUnsent = await unsent(dir);
  const committed = await commitAll(dir, message.trim() || "Saved from Spinneret", a);
  const branch = await branchOf(dir);
  const push = () => git.push({ fs, http, dir, remote: "origin", ref: branch, onAuth: auth(a) });
  try {
    await push();
  } catch (e) {
    if ((e as { code?: string }).code !== "PushRejectedError") throw e;
    const got = await pull(dir, a, http);
    if (got.conflicts.length) return { saved: false, conflicts: got.conflicts };
    await push();
  }
  return { saved: true, nothingToSave: !committed && !hadUnsent, conflicts: [] };
}

/** The file → blob id map of a commit. */
async function filesOf(dir: string, ref: string | null): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!ref) return out;
  await git.walk({
    fs,
    dir,
    trees: [TREE({ ref })],
    map: async (file, [e]) => {
      if (!e || file === ".") return true;
      if ((await e.type()) === "blob") out.set(file, await e.oid());
      return true;
    },
  });
  return out;
}

/** Bring GitHub's changes in. Files changed only on GitHub are taken, files changed only here are kept,
 * and files changed on both are left alone and listed until a choice is made (resolve). */
async function combine(dir: string, theirs: string, a: Account, choices: Pending["choices"]): Promise<string[]> {
  const ours = await git.resolveRef({ fs, dir, ref: "HEAD" });
  const [base] = await git.findMergeBase({ fs, dir, oids: [ours, theirs] });
  const branch = await branchOf(dir);
  if (base === theirs) return []; // GitHub has nothing new
  if (base === ours) {
    // Nothing new here: just move up to GitHub's version.
    await git.writeRef({ fs, dir, ref: `refs/heads/${branch}`, value: theirs, force: true });
    await git.checkout({ fs, dir, ref: branch, force: true });
    return [];
  }
  const [b, o, t] = await Promise.all([filesOf(dir, base), filesOf(dir, ours), filesOf(dir, theirs)]);
  const all = new Set([...b.keys(), ...o.keys(), ...t.keys()]);
  const take: { file: string; from: string | undefined }[] = []; // files to set to GitHub's version (undefined: delete)
  const conflicts: string[] = [];
  for (const file of [...all].sort()) {
    const [vb, vo, vt] = [b.get(file), o.get(file), t.get(file)];
    if (vo === vt || vt === vb) continue; // same on both, or GitHub didn't change it: keep ours
    if (vo === vb) take.push({ file, from: vt }); // only GitHub changed it
    else if (choices[file] === "theirs") take.push({ file, from: vt });
    else if (choices[file] !== "mine") conflicts.push(file);
  }
  if (conflicts.length) return conflicts;
  for (const { file, from } of take) {
    const full = path.join(dir, file);
    if (from === undefined) {
      fs.rmSync(full, { force: true });
      await git.remove({ fs, dir, filepath: file });
    } else {
      const { blob } = await git.readBlob({ fs, dir, oid: from });
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, blob);
      await git.add({ fs, dir, filepath: file });
    }
  }
  await git.commit({ fs, dir, message: "Got the latest from GitHub", author: who(a), parent: [ours, theirs] });
  return [];
}

/** Get latest: what was saved from the other computer. Changes made here are kept (committed first). */
export async function pull(dir: string, a: Account, http: Http = nodeHttp): Promise<{ updated: boolean; conflicts: string[] }> {
  const waiting = (await status(dir)).conflicts;
  if (waiting.length) return { updated: false, conflicts: waiting };
  await commitAll(dir, "Changes on this computer, before getting the latest", a);
  const branch = await branchOf(dir);
  await git.fetch({ fs, http, dir, remote: "origin", ref: branch, singleBranch: true, onAuth: auth(a) });
  const theirs = await git.resolveRef({ fs, dir, ref: `refs/remotes/origin/${branch}` });
  const before = await git.resolveRef({ fs, dir, ref: "HEAD" });
  const conflicts = await combine(dir, theirs, a, {});
  if (conflicts.length) {
    fs.writeFileSync(pendingFile(dir), JSON.stringify({ theirs, files: conflicts, choices: {} } satisfies Pending));
    return { updated: false, conflicts };
  }
  return { updated: (await git.resolveRef({ fs, dir, ref: "HEAD" })) !== before, conflicts: [] };
}

/** Pick which version of a conflicting file to keep. When every file has a choice, the latest is brought in. */
export async function resolve(dir: string, file: string, keep: "mine" | "theirs", a: Account): Promise<string[]> {
  const pending = readPending(dir);
  if (!pending || !pending.files.includes(file)) return [];
  pending.choices[file] = keep;
  const left = pending.files.filter((f) => !pending.choices[f]);
  if (left.length) {
    fs.writeFileSync(pendingFile(dir), JSON.stringify(pending));
    return left;
  }
  await combine(dir, pending.theirs, a, pending.choices);
  fs.rmSync(pendingFile(dir), { force: true });
  return [];
}

export interface Entry {
  id: string;
  message: string;
  author: string;
  time: number;
}

/** The latest saves, newest first. */
export async function history(dir: string, depth = 50): Promise<Entry[]> {
  const log = await git.log({ fs, dir, depth });
  return log.map((c) => ({
    id: c.oid,
    message: c.commit.message.trim(),
    author: c.commit.author.name,
    time: c.commit.author.timestamp * 1000,
  }));
}
