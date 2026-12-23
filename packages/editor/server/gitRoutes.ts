// HTTP routes for version control, used by the Projects screen and the editor's Version control tab.
//   /__git/account            GET who's signed in · POST {token} sign in with a token · DELETE sign out
//   /__git/device             POST start the code sign-in · /__git/device/poll POST {deviceCode}
//   /__git/repos              GET the user's repos
//   /__git/clone              POST {cloneUrl, name} download a repo into the projects folder and open it
//   /__git/status, /history   GET for the open project
//   /__git/save {message}, /pull, /resolve {file, keep}, /publish {name, private}   POST for the open project
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import type { IncomingMessage, ServerResponse } from "node:http";
import { AccountStore, clone, history, publish, pull, resolve, save, status, type Account } from "./vcs";
import { githubApi, type GitHubApi } from "./github";

/** Spinneret's GitHub app (an OAuth app with device flow), used by the code sign-in. Public, not a secret. */
export const GITHUB_CLIENT_ID = process.env.SPINNERET_GITHUB_CLIENT_ID ?? "Ov23liagOn90I63SyG0h";

/** Where the sign-in is kept: the desktop app's config folder, or ~/.spinneret. */
export function accountFile() {
  const dir = process.env.SPINNERET_CONFIG ?? path.join(os.homedir(), ".spinneret");
  return path.join(dir, "github.json");
}

export interface GitRouteOptions {
  projectsDir: string;
  /** The open project's folder. */
  current(): string | null;
  /** Open a project folder in the editor. */
  open(dir: string): void;
  /** A free folder name in the projects folder. */
  freeFolder(name: string): string;
  file?: string;
  api?: GitHubApi;
  clientId?: string;
}

function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((ok, fail) => {
    const parts: Buffer[] = [];
    req.on("data", (c: Buffer) => parts.push(c));
    req.on("end", () => {
      try {
        ok(JSON.parse(Buffer.concat(parts).toString("utf8") || "{}"));
      } catch (e) {
        fail(e);
      }
    });
    req.on("error", fail);
  });
}

/** Turns errors from Git or GitHub into something a person can act on. */
function friendly(e: unknown): string {
  const err = e as { code?: string; message?: string; data?: { statusCode?: number } };
  if (err.code === "HttpError" && (err.data?.statusCode === 401 || err.data?.statusCode === 403))
    return "GitHub didn't let this account in. Sign out and sign in again, or check you can open this repo on GitHub.";
  if (err.code === "HttpError" && err.data?.statusCode === 404) return "GitHub couldn't find that repo (it may have been renamed or deleted).";
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|fetch failed/i.test(String(err.message))) return "Couldn't reach GitHub. Check your internet connection.";
  return err.message ?? String(e);
}

export function createGitRoutes(o: GitRouteOptions) {
  const store = new AccountStore(o.file ?? accountFile());
  const api = o.api ?? githubApi();
  const clientId = o.clientId ?? GITHUB_CLIENT_ID;

  const signIn = async (token: string): Promise<Account> => {
    const u = await api.user(token);
    const a = { token, ...u };
    store.save(a);
    return a;
  };

  /** Handles /__git/* and returns true, or returns false for anything else. */
  return async (req: IncomingMessage, res: ServerResponse): Promise<boolean> => {
    const url = new URL(req.url ?? "/", "http://x");
    if (!url.pathname.startsWith("/__git/")) return false;
    const route = url.pathname.slice("/__git/".length);
    const send = (code: number, body: unknown) => {
      res.writeHead(code, { "Content-Type": "application/json" });
      res.end(JSON.stringify(body));
    };
    try {
      const body = req.method === "POST" ? await readBody(req) : {};
      if (route === "account") {
        if (req.method === "DELETE") {
          store.clear();
          return send(200, { signedIn: false }), true;
        }
        if (req.method === "POST") {
          const token = String(body.token ?? "").trim();
          if (!token) return send(400, { error: "Paste a token first." }), true;
          const a = await signIn(token);
          return send(200, { signedIn: true, login: a.login, name: a.name }), true;
        }
        const a = store.load();
        return send(200, { signedIn: !!a, login: a?.login, name: a?.name, canUseCode: !!clientId }), true;
      }
      if (route === "device") {
        if (!clientId) return send(400, { error: "Code sign-in isn't set up yet. Paste a token instead." }), true;
        return send(200, await api.deviceStart(clientId)), true;
      }
      if (route === "device/poll") {
        const r = await api.devicePoll(clientId, String(body.deviceCode ?? ""));
        if ("token" in r) {
          const a = await signIn(r.token);
          return send(200, { signedIn: true, login: a.login, name: a.name }), true;
        }
        return send(200, r), true;
      }

      const a = store.load();
      if (!a) return send(401, { error: "Sign in to GitHub first." }), true;

      if (route === "repos") return send(200, { repos: await api.repos(a.token) }), true;
      if (route === "clone") {
        const cloneUrl = String(body.cloneUrl ?? "");
        if (!/^https:\/\//.test(cloneUrl) && !/^http:\/\/127\.0\.0\.1[:/]/.test(cloneUrl)) return send(400, { error: "That isn't a GitHub address." }), true;
        const dir = o.freeFolder(String(body.name ?? "Game"));
        await clone(dir, cloneUrl, a);
        if (!fs.existsSync(path.join(dir, "project.json"))) {
          fs.rmSync(dir, { recursive: true, force: true }); // our own download, just made
          return send(400, { error: "That repo isn't a Spinneret game (it has no project.json at the top)." }), true;
        }
        o.open(dir);
        return send(200, { path: dir.split(path.sep).join("/") }), true;
      }

      const dir = o.current();
      if (!dir) return send(409, { error: "No project is open" }), true;
      if (route === "status") return send(200, { ...(await status(dir)), login: a.login }), true;
      if (route === "history") return send(200, { entries: (await status(dir)).isRepo ? await history(dir) : [] }), true;
      if (route === "save") return send(200, await save(dir, String(body.message ?? ""), a)), true;
      if (route === "pull") return send(200, await pull(dir, a)), true;
      if (route === "resolve") {
        const keep = body.keep === "theirs" ? "theirs" : "mine";
        return send(200, { conflicts: await resolve(dir, String(body.file ?? ""), keep, a) }), true;
      }
      if (route === "publish") {
        const name = String(body.name ?? "").trim().replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "my-game";
        const repo = await api.createRepo(a.token, name, body.private !== false);
        await publish(dir, repo.cloneUrl, a);
        return send(200, { fullName: repo.fullName }), true;
      }
      return send(404, { error: "Unknown route" }), true;
    } catch (e) {
      return send(500, { error: friendly(e) }), true;
    }
  };
}
