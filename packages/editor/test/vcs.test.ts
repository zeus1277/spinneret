import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { gitServer, type GitServer } from "./gitServer";
import { AccountStore, clone, history, publish, pull, resolve, save, status, type Account } from "../server/vcs";

const account: Account = { token: "t", login: "zeus1277", name: "Zeus", email: "1+zeus1277@users.noreply.github.com" };
let server: GitServer;
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "spin-vcs-"));
const write = (dir: string, rel: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
  fs.writeFileSync(path.join(dir, rel), text);
};
const read = (dir: string, rel: string) => fs.readFileSync(path.join(dir, rel), "utf8");

/** A game already on GitHub, opened on two computers ("pc" and "mac"). */
async function twoComputers() {
  const url = server.bare(`game${Math.random().toString(36).slice(2, 8)}`);
  const first = tmp();
  write(first, "project.json", '{"name":"Game"}');
  write(first, "scripts/Player.silk", "speed = 5\n");
  await publish(first, url, account);
  const pc = path.join(tmp(), "Game");
  const mac = path.join(tmp(), "Game");
  await clone(pc, url, account);
  await clone(mac, url, account);
  return { url, pc, mac };
}

beforeAll(async () => {
  server = await gitServer();
});
afterAll(() => server.close());

describe("version control", () => {
  it("puts a project on GitHub, then opens it on another computer", async () => {
    const { pc } = await twoComputers();
    expect(read(pc, "scripts/Player.silk")).toBe("speed = 5\n");
    const st = await status(pc);
    expect(st).toMatchObject({ isRepo: true, branch: "main", changes: [], conflicts: [] });
    expect((await history(pc))[0]).toMatchObject({ author: "Zeus" });
  });

  it("lists what changed since the last save: added, changed and deleted files", async () => {
    const { pc } = await twoComputers();
    write(pc, "scripts/Player.silk", "speed = 8\n");
    write(pc, "scripts/Trains.silk", "x = 1\n");
    fs.rmSync(path.join(pc, "project.json"));
    const st = await status(pc);
    expect(st.changes).toEqual([
      { path: "project.json", change: "deleted" },
      { path: "scripts/Player.silk", change: "changed" },
      { path: "scripts/Trains.silk", change: "added" },
    ]);
  });

  it("a folder that isn't a Git repo says so", async () => {
    expect(await status(tmp())).toMatchObject({ isRepo: false });
  });

  it("saving on one computer and getting the latest on the other", async () => {
    const { pc, mac } = await twoComputers();
    write(pc, "scripts/Player.silk", "speed = 8\n");
    expect(await save(pc, "faster player", account)).toMatchObject({ saved: true });
    expect((await status(pc)).changes).toEqual([]);
    expect(await pull(mac, account)).toMatchObject({ updated: true, conflicts: [] });
    expect(read(mac, "scripts/Player.silk")).toBe("speed = 8\n");
    expect((await history(mac))[0].message).toBe("faster player");
  });

  it("saving when the other computer saved first gets its changes, then saves (different files)", async () => {
    const { pc, mac } = await twoComputers();
    write(pc, "scripts/Player.silk", "speed = 8\n");
    await save(pc, "pc", account);
    write(mac, "project.json", '{"name":"Game 2"}');
    expect(await save(mac, "mac", account)).toMatchObject({ saved: true, conflicts: [] });
    expect(read(mac, "scripts/Player.silk")).toBe("speed = 8\n");
    await pull(pc, account);
    expect(read(pc, "project.json")).toBe('{"name":"Game 2"}');
  });

  it("when both changed the same file it asks which to keep, then finishes", async () => {
    const { pc, mac } = await twoComputers();
    write(pc, "scripts/Player.silk", "speed = 8\n");
    await save(pc, "pc", account);
    write(mac, "scripts/Player.silk", "speed = 2\n");
    write(mac, "README.md", "mac notes\n");
    const r = await save(mac, "mac", account);
    expect(r).toMatchObject({ saved: false, conflicts: ["scripts/Player.silk"] });
    expect((await status(mac)).conflicts).toEqual(["scripts/Player.silk"]);
    expect(read(mac, "scripts/Player.silk")).toBe("speed = 2\n"); // untouched until a choice is made
    await resolve(mac, "scripts/Player.silk", "theirs", account);
    expect(read(mac, "scripts/Player.silk")).toBe("speed = 8\n");
    expect(read(mac, "README.md")).toBe("mac notes\n");
    expect((await status(mac)).conflicts).toEqual([]);
    expect(await save(mac, "after choosing", account)).toMatchObject({ saved: true });
    await pull(pc, account);
    expect(read(pc, "README.md")).toBe("mac notes\n");
    expect(read(pc, "scripts/Player.silk")).toBe("speed = 8\n");
  });

  it("keeping mine keeps this computer's version", async () => {
    const { pc, mac } = await twoComputers();
    write(pc, "scripts/Player.silk", "speed = 8\n");
    await save(pc, "pc", account);
    write(mac, "scripts/Player.silk", "speed = 2\n");
    await pull(mac, account);
    await resolve(mac, "scripts/Player.silk", "mine", account);
    expect(read(mac, "scripts/Player.silk")).toBe("speed = 2\n");
    await save(mac, "mine wins", account);
    await pull(pc, account);
    expect(read(pc, "scripts/Player.silk")).toBe("speed = 2\n");
  });

  it("after choosing in a conflict, the result isn't on GitHub until saved, and saving sends it", async () => {
    const { pc, mac } = await twoComputers();
    write(pc, "scripts/Player.silk", "speed = 8\n");
    await save(pc, "pc", account);
    write(mac, "scripts/Player.silk", "speed = 2\n");
    await pull(mac, account);
    await resolve(mac, "scripts/Player.silk", "mine", account);
    expect(await status(mac)).toMatchObject({ changes: [], unsent: true });
    expect(await save(mac, "", account)).toMatchObject({ saved: true, nothingToSave: false });
    expect(await status(mac)).toMatchObject({ unsent: false });
  });

  it("nothing to save is fine", async () => {
    const { pc } = await twoComputers();
    expect(await save(pc, "nothing", account)).toMatchObject({ saved: true, nothingToSave: true });
  });
});

describe("the GitHub account", () => {
  it("is remembered in a file only the user can read, and forgotten on sign out", () => {
    const file = path.join(tmp(), "nested", "github.json");
    const store = new AccountStore(file);
    expect(store.load()).toBeNull();
    store.save(account);
    expect(new AccountStore(file).load()).toEqual(account);
    if (process.platform !== "win32") expect(fs.statSync(file).mode & 0o777).toBe(0o600);
    store.clear();
    expect(store.load()).toBeNull();
  });
});
