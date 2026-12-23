import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import http from "node:http";
import { gitServer, type GitServer } from "./gitServer";
import { createGitRoutes } from "../server/gitRoutes";
import type { GitHubApi, Repo } from "../server/github";

let server: GitServer;
beforeAll(async () => {
  server = await gitServer();
});
afterAll(() => server.close());

/** The routes behind a real HTTP server, with a pretend GitHub API whose repos live on the test Git server. */
async function setup(clientId = "") {
  const projects = fs.mkdtempSync(path.join(os.tmpdir(), "spin-proj-"));
  const made: Repo[] = [];
  const api: GitHubApi = {
    user: async (token) => {
      if (token !== "good") throw new Error("GitHub didn't accept the sign-in (the token may be wrong or expired).");
      return { login: "zeus1277", name: "Zeus", email: "1+zeus1277@users.noreply.github.com" };
    },
    repos: async () => made,
    createRepo: async (_t, name, isPrivate) => {
      const repo = { fullName: `zeus1277/${name}`, name, private: isPrivate, cloneUrl: server.bare(name), description: "", updatedAt: "" };
      made.push(repo);
      return repo;
    },
    deviceStart: async () => ({ deviceCode: "dc", userCode: "ABCD-1234", verificationUri: "https://github.com/login/device", interval: 5, expiresIn: 900 }),
    devicePoll: async (_c, code) => (code === "dc" ? { token: "good" } : { waiting: true }),
  };
  let current: string | null = null;
  const routes = createGitRoutes({
    projectsDir: projects,
    current: () => current,
    open: (d) => (current = d),
    freeFolder: (n) => path.join(projects, n),
    file: path.join(projects, ".config", "github.json"),
    api,
    clientId,
  });
  const srv = http.createServer(async (req, res) => {
    if (!(await routes(req, res))) res.writeHead(404).end();
  });
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
  const call = async (route: string, body?: unknown, method = body === undefined ? "GET" : "POST") => {
    const r = await fetch(`${base}/__git/${route}`, { method, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: r.status, ...(await r.json()) };
  };
  return { call, projects, setCurrent: (d: string) => (current = d), getCurrent: () => current, made, close: () => srv.close() };
}

describe("version control routes", () => {
  it("signs in with a token, says who's signed in, and signs out", async () => {
    const s = await setup();
    expect(await s.call("account")).toMatchObject({ signedIn: false, canUseCode: false });
    expect(await s.call("account", { token: "bad" })).toMatchObject({ status: 500, error: expect.stringMatching(/didn't accept/) });
    expect(await s.call("account", { token: "good" })).toMatchObject({ signedIn: true, login: "zeus1277" });
    expect(await s.call("account")).toMatchObject({ signedIn: true, login: "zeus1277" });
    expect(await s.call("account", undefined, "DELETE")).toMatchObject({ signedIn: false });
    expect(await s.call("repos")).toMatchObject({ status: 401 });
    s.close();
  });

  it("signs in with a code when the GitHub app is set up", async () => {
    const s = await setup("Iv1.test");
    expect(await s.call("account")).toMatchObject({ canUseCode: true });
    expect(await s.call("device", {})).toMatchObject({ userCode: "ABCD-1234" });
    expect(await s.call("device/poll", { deviceCode: "other" })).toMatchObject({ waiting: true });
    expect(await s.call("device/poll", { deviceCode: "dc" })).toMatchObject({ signedIn: true, login: "zeus1277" });
    s.close();
  });

  it("puts a project on GitHub, then opens it from GitHub into the projects folder", async () => {
    const s = await setup();
    await s.call("account", { token: "good" });
    const game = path.join(s.projects, "My Game");
    fs.mkdirSync(game);
    fs.writeFileSync(path.join(game, "project.json"), '{"name":"My Game"}');
    s.setCurrent(game);
    expect(await s.call("status")).toMatchObject({ isRepo: false });
    expect(await s.call("publish", { name: "My Game", private: true })).toMatchObject({ fullName: "zeus1277/My-Game" });
    expect(await s.call("status")).toMatchObject({ isRepo: true, changes: [] });

    const repo = (await s.call("repos")).repos[0];
    expect(await s.call("clone", { cloneUrl: repo.cloneUrl, name: "My Game 2" })).toMatchObject({ status: 200 });
    expect(s.getCurrent()).toBe(path.join(s.projects, "My Game 2"));
    expect(fs.readFileSync(path.join(s.projects, "My Game 2", "project.json"), "utf8")).toBe('{"name":"My Game"}');

    fs.writeFileSync(path.join(s.projects, "My Game 2", "notes.md"), "hi");
    expect((await s.call("status")).changes).toEqual([{ path: "notes.md", change: "added" }]);
    expect(await s.call("save", { message: "notes" })).toMatchObject({ saved: true });
    expect((await s.call("history")).entries[0]).toMatchObject({ message: "notes", author: "Zeus" });
    s.close();
  });

  it("won't open a repo that isn't a Spinneret game, and leaves nothing behind", async () => {
    const s = await setup();
    await s.call("account", { token: "good" });
    const other = path.join(s.projects, "other");
    fs.mkdirSync(other);
    fs.writeFileSync(path.join(other, "README.md"), "not a game");
    s.setCurrent(other);
    const { fullName } = await s.call("publish", { name: "not-a-game" });
    const repo = s.made.find((r) => r.fullName === fullName)!;
    expect(await s.call("clone", { cloneUrl: repo.cloneUrl, name: "Copy" })).toMatchObject({ status: 400, error: expect.stringMatching(/isn't a Spinneret game/) });
    expect(fs.existsSync(path.join(s.projects, "Copy"))).toBe(false);
    s.close();
  });
});
