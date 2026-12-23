import { useEffect, useState } from "react";
import { OpenFromGitHub } from "../vcs/OpenFromGitHub";

type Entry = { name: string; path: string; type: "2d" | "3d" };
type Example = { id: string; name: string; type: "2d" | "3d" };
type Listing = { dir: string; current: string | null; recent: Entry[]; projects: Entry[]; examples?: Example[] };

async function post(route: string, body: unknown) {
  const r = await fetch(route, { method: "POST", body: JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error ?? r.statusText);
  return j;
}

/** Opening a project reloads the editor so everything starts fresh for it. */
const openAndReload = (path: string) => post("/__projects/open", { path }).then(() => location.reload());

function NewProject({ firstRun, onCancel }: { firstRun: boolean; onCancel?: () => void }) {
  const [type, setType] = useState<"2d" | "3d" | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const create = async () => {
    if (!type) return;
    setBusy(true);
    try {
      await post("/__projects/create", { name: name.trim() || "My Game", type });
      location.reload();
    } catch (e) {
      alert(String(e));
      setBusy(false);
    }
  };
  return (
    <div className="pm-new">
      <h1>{firstRun ? "Welcome! What are you making?" : "New project"}</h1>
      <div className="pm-types">
        <button className={"pm-type" + (type === "2d" ? " picked" : "")} onClick={() => setType("2d")}>
          <span className="pm-type-icon">▦</span>
          <b>2D</b>
          <span>Pixel art, platformers, top-down games. Sprites, tilemaps, 2D physics.</span>
        </button>
        <button className={"pm-type" + (type === "3d" ? " picked" : "")} onClick={() => setType("3d")}>
          <span className="pm-type-icon">◆</span>
          <b>3D</b>
          <span>3D worlds and models. Meshes, lights, 3D physics. You can still add 2D UI.</span>
        </button>
      </div>
      {type && (
        <form
          className="pm-name"
          onSubmit={(e) => {
            e.preventDefault();
            create();
          }}
        >
          <input autoFocus placeholder="Project name, e.g. Space Cat" value={name} onChange={(e) => setName(e.target.value)} />
          <button className="play" type="submit" disabled={busy}>
            Create {type.toUpperCase()} project
          </button>
        </form>
      )}
      {onCancel && (
        <button className="pm-link" onClick={onCancel}>
          ← Back to projects
        </button>
      )}
    </div>
  );
}

/** The engine's examples: clicking one copies it into your projects and opens the copy. */
function ExampleList({ examples }: { examples: Example[] }) {
  if (!examples.length) return null;
  return (
    <>
      <h3>Examples</h3>
      <p className="pm-path">Play them, read their scripts, change anything: opening one makes your own copy.</p>
      {examples.map((ex) => (
        <div
          key={ex.id}
          className="pm-row"
          title="Make a copy in your projects and open it"
          onClick={() => post("/__projects/copy-example", { id: ex.id }).then(() => location.reload(), (e) => alert(String(e)))}
        >
          <span className={"pm-badge " + ex.type}>{ex.type.toUpperCase()}</span>
          <div>
            <b>{ex.name}</b>
            <div className="pm-path">Example: opens a copy</div>
          </div>
        </div>
      ))}
    </>
  );
}

function ProjectList({ list, onNew, onGitHub }: { list: Listing; onNew: () => void; onGitHub: () => void }) {
  const [path, setPath] = useState("");
  const others = list.projects.filter((p) => !list.recent.some((r) => r.path === p.path));
  const row = (p: Entry) => (
    <div key={p.path} className="pm-row" onClick={() => openAndReload(p.path).catch((e) => alert(String(e)))}>
      <span className={"pm-badge " + p.type}>{p.type.toUpperCase()}</span>
      <div>
        <b>{p.name}</b>
        <div className="pm-path">{p.path}</div>
      </div>
    </div>
  );
  return (
    <div className="pm-list">
      <div className="pm-head">
        <h1>🕸 Spinneret <span className="pm-sub">Projects</span></h1>
        <div className="spacer" />
        <button onClick={onGitHub}>Open from GitHub</button>
        <button className="play" onClick={onNew}>
          ＋ New project
        </button>
      </div>
      {list.recent.length > 0 && <h3>Recent</h3>}
      {list.recent.map(row)}
      {others.length > 0 && <h3>In {list.dir}</h3>}
      {others.map(row)}
      <ExampleList examples={list.examples ?? []} />
      <form
        className="pm-open"
        onSubmit={(e) => {
          e.preventDefault();
          if (path.trim()) openAndReload(path.trim()).catch((err) => alert(String(err)));
        }}
      >
        <input placeholder="Open another folder: paste its full path" value={path} onChange={(e) => setPath(e.target.value)} />
        <button type="submit">Open</button>
      </form>
    </div>
  );
}

/** Godot-style Project Manager: shown when no project is open. */
export function ProjectManager() {
  const [list, setList] = useState<Listing | null>(null);
  const [creating, setCreating] = useState(false);
  const [gitHub, setGitHub] = useState(false);
  useEffect(() => {
    fetch("/__projects")
      .then((r) => r.json())
      .then(setList);
  }, []);
  if (!list) return null;
  const firstRun = list.recent.length === 0 && list.projects.length === 0;
  return (
    <div className="pm">
      <div className="pm-brand">🕸 Spinneret</div>
      {firstRun || creating ? (
        <>
          <NewProject firstRun={firstRun} onCancel={firstRun ? undefined : () => setCreating(false)} />
          {firstRun && (
            <div className="pm-list">
              <p className="pm-path">
                Already have a game on GitHub?{" "}
                <button className="pm-link" onClick={() => setGitHub(true)}>
                  Open from GitHub
                </button>
              </p>
              <ExampleList examples={list.examples ?? []} />
            </div>
          )}
        </>
      ) : (
        <ProjectList list={list} onNew={() => setCreating(true)} onGitHub={() => setGitHub(true)} />
      )}
      {gitHub && <OpenFromGitHub onClose={() => setGitHub(false)} />}
    </div>
  );
}

/** Leave the current project and go back to the Project Manager. */
export const closeProject = () => post("/__projects/close", {}).then(() => location.reload());
