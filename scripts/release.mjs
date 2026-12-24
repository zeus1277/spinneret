// Makes a new desktop release: sets the app's version and commits it (the notes go in the commit message).
//   npm run release 0.3.0 -- "What's new (shown in the update pop-up)"
// Pushing that to main starts the GitHub build (.github/workflows/release.yml), which makes the v0.3.0 release.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const [version, notes] = process.argv.slice(2);
if (!/^\d+\.\d+\.\d+$/.test(version ?? "")) {
  console.error('Give a version like 0.3.0: npm run release 0.3.0 -- "What\'s new"');
  process.exit(1);
}

const conf = path.join(repo, "desktop/src-tauri/tauri.conf.json");
const json = JSON.parse(fs.readFileSync(conf, "utf8"));
const was = json.version;
if (was === version) {
  console.error(`The app is already ${version}.`);
  process.exit(1);
}
json.version = version;
fs.writeFileSync(conf, JSON.stringify(json, null, 2) + "\n");

const cargo = path.join(repo, "desktop/src-tauri/Cargo.toml");
fs.writeFileSync(cargo, fs.readFileSync(cargo, "utf8").replace(/^version = ".*"$/m, `version = "${version}"`));

// the engine knows its own version too (games can ask for a newer one in project.json: "engine": "0.8.0")
const ver = path.join(repo, "packages/runtime/src/version.ts");
fs.writeFileSync(ver, fs.readFileSync(ver, "utf8").replace(/export const ENGINE_VERSION = ".*";/, `export const ENGINE_VERSION = "${version}";`));

const git = (...a) => execFileSync("git", a, { cwd: repo, stdio: "inherit" });
git("add", conf, cargo, ver);
git("commit", "-m", `Spinneret ${version}`, "-m", notes || `Spinneret ${version}`);
console.log(`Spinneret ${was} → ${version}. Push it to main to build the release.`);
