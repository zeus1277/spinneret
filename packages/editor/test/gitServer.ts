// A real Git server for tests: Node's http in front of `git http-backend`, serving bare repos in a folder.
import http from "node:http";
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

export interface GitServer {
  url: string;
  root: string;
  /** Make an empty bare repo `<name>.git` and return its URL. */
  bare(name: string): string;
  close(): Promise<void>;
}

export async function gitServer(): Promise<GitServer> {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "spin-git-"));
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    const cgi = spawn("git", ["http-backend"], {
      env: {
        ...process.env,
        GIT_PROJECT_ROOT: root,
        GIT_HTTP_EXPORT_ALL: "1",
        REMOTE_USER: "tester", // lets pushes in
        PATH_INFO: decodeURIComponent(url.pathname),
        QUERY_STRING: url.search.slice(1),
        REQUEST_METHOD: req.method ?? "GET",
        CONTENT_TYPE: req.headers["content-type"] ?? "",
      },
    });
    req.pipe(cgi.stdin);
    let head = Buffer.alloc(0);
    let headDone = false;
    cgi.stdout.on("data", (chunk: Buffer) => {
      if (headDone) return void res.write(chunk);
      head = Buffer.concat([head, chunk]);
      const end = head.indexOf("\r\n\r\n");
      if (end < 0) return;
      headDone = true;
      let status = 200;
      for (const line of head.subarray(0, end).toString().split("\r\n")) {
        const i = line.indexOf(":");
        const k = line.slice(0, i).trim();
        const v = line.slice(i + 1).trim();
        if (k.toLowerCase() === "status") status = parseInt(v);
        else res.setHeader(k, v);
      }
      res.writeHead(status);
      res.write(head.subarray(end + 4));
    });
    cgi.on("close", () => res.end());
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as { port: number }).port;
  const url = `http://127.0.0.1:${port}`;
  return {
    url,
    root,
    bare(name) {
      const dir = path.join(root, `${name}.git`);
      execFileSync("git", ["init", "-q", "--bare", "-b", "main", dir]);
      return `${url}/${name}.git`;
    },
    close: () => new Promise((r) => server.close(() => r())),
  };
}
