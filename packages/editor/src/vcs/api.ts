// The editor's side of version control: calls the /__git routes (server/gitRoutes.ts).

export type Change = "added" | "changed" | "deleted";
export interface Account { signedIn: boolean; login?: string; name?: string; canUseCode?: boolean }
export interface Repo { fullName: string; name: string; private: boolean; cloneUrl: string; description: string; updatedAt: string }
export interface Status { isRepo: boolean; branch?: string; remote?: string; changes: { path: string; change: Change }[]; conflicts: string[]; unsent: boolean; login?: string }
export interface Entry { id: string; message: string; author: string; time: number }
export interface DeviceCode { deviceCode: string; userCode: string; verificationUri: string; interval: number; expiresIn: number }
export type DevicePoll = Account | { waiting: true; slowDown?: boolean } | { error: string };

async function call<T>(route: string, body?: unknown, method = body === undefined ? "GET" : "POST"): Promise<T> {
  const r = await fetch(`/__git/${route}`, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? r.statusText);
  return j as T;
}

export const vcs = {
  account: () => call<Account>("account"),
  signInWithToken: (token: string) => call<Account>("account", { token }),
  signOut: () => call<Account>("account", undefined, "DELETE"),
  startCode: () => call<DeviceCode>("device", {}),
  pollCode: (deviceCode: string) => call<DevicePoll>("device/poll", { deviceCode }),
  repos: () => call<{ repos: Repo[] }>("repos").then((r) => r.repos),
  clone: (repo: Repo) => call<{ path: string }>("clone", { cloneUrl: repo.cloneUrl, name: repo.name }),
  status: () => call<Status>("status"),
  history: () => call<{ entries: Entry[] }>("history").then((r) => r.entries),
  save: (message: string) => call<{ saved: boolean; nothingToSave?: boolean; conflicts: string[] }>("save", { message }),
  pull: () => call<{ updated: boolean; conflicts: string[] }>("pull", {}),
  resolve: (file: string, keep: "mine" | "theirs") => call<{ conflicts: string[] }>("resolve", { file, keep }),
  publish: (name: string, isPrivate: boolean) => call<{ fullName: string }>("publish", { name, private: isPrivate }),
};

/** GitHub's page for making a token Spinneret can use (repo access), filled in. */
export const NEW_TOKEN_URL = "https://github.com/settings/tokens/new?scopes=repo&description=Spinneret";
