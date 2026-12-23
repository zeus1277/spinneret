import { useCallback, useEffect, useState } from "react";
import { vcs, type Account, type Entry, type Status } from "./api";
import { SignIn } from "./SignIn";

const WORD = { added: "new", changed: "changed", deleted: "deleted" } as const;
const ago = (t: number) => {
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(t).toLocaleDateString();
};

/** The Version control tab: what changed, Save to GitHub, Get latest, conflicts, history. */
export function VersionControlPanel({ saveEditor, projectName }: { saveEditor(): Promise<void>; projectName: string }) {
  const [account, setAccount] = useState<Account | null>(null);
  const [st, setSt] = useState<Status | null>(null);
  const [log, setLog] = useState<Entry[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<string>();
  const [note, setNote] = useState<string>();
  const [error, setError] = useState<string>();
  const [publishName, setPublishName] = useState(projectName.replace(/[^A-Za-z0-9._-]+/g, "-"));
  const [isPrivate, setPrivate] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const a = await vcs.account();
      setAccount(a);
      if (!a.signedIn) return;
      const s = await vcs.status();
      setSt(s);
      setLog(s.isRepo ? await vcs.history() : []);
    } catch (e) {
      setError(String((e as Error).message ?? e));
    }
  }, []);
  useEffect(() => {
    void refresh();
    const onFocus = () => void refresh(); // files may have changed while you were away
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refresh]);

  const run = async (what: string, job: () => Promise<string | void>, reload = false) => {
    setBusy(what);
    setError(undefined);
    setNote(undefined);
    try {
      const done = await job();
      if (reload) return location.reload(); // show the files that came from GitHub
      if (done) setNote(done);
      await refresh();
    } catch (e) {
      setError(String((e as Error).message ?? e));
    } finally {
      setBusy(undefined);
    }
  };

  if (!account) return <div className="hint">Checking GitHub…</div>;
  if (!account.signedIn)
    return (
      <div className="vc-panel">
        <SignIn account={account} onSignedIn={() => void refresh()} />
      </div>
    );
  if (!st) return <div className="hint">Looking at the project…</div>;

  if (!st.isRepo)
    return (
      <div className="vc-panel">
        <h3>Put this project on GitHub</h3>
        <p className="vc-dim">Makes a new repo on your GitHub account ({account.login}) and saves the project there, so you can open it on your other computer.</p>
        <div className="vc-row">
          <input value={publishName} onChange={(e) => setPublishName(e.target.value)} placeholder="repo name" />
          <label className="vc-check">
            <input type="checkbox" checked={isPrivate} onChange={(e) => setPrivate(e.target.checked)} /> Private
          </label>
          <button
            className="play"
            disabled={!!busy || !publishName.trim()}
            onClick={() =>
              run("publish", async () => {
                await saveEditor();
                const r = await vcs.publish(publishName, isPrivate);
                return `On GitHub as ${r.fullName}.`;
              })
            }
          >
            {busy ? "Putting it on GitHub…" : "Put on GitHub"}
          </button>
        </div>
        {error && <p className="vc-error">{error}</p>}
      </div>
    );

  const resolve = (file: string, keep: "mine" | "theirs") =>
    run("resolve", async () => {
      const r = await vcs.resolve(file, keep);
      if (!r.conflicts.length) location.reload();
    });

  return (
    <div className="vc-panel">
      <div className="vc-top">
        <span className="vc-dim">{st.remote?.replace(/^https:\/\/github\.com\//, "").replace(/\.git$/, "")}</span>
        <div className="spacer" />
        <button disabled={!!busy} onClick={() => run("pull", async () => {
          await saveEditor();
          const r = await vcs.pull();
          if (r.conflicts.length) return;
          if (!r.updated) return "You already have the latest.";
          location.reload();
        })}>
          {busy === "pull" ? "Getting the latest…" : "⬇ Get latest"}
        </button>
      </div>

      {st.conflicts.length > 0 && (
        <div className="vc-conflicts">
          <b>Both computers changed {st.conflicts.length === 1 ? "this file" : "these files"}. Which do you want to keep?</b>
          {st.conflicts.map((f) => (
            <div key={f} className="vc-conflict">
              <code>{f}</code>
              <div className="spacer" />
              <button disabled={!!busy} onClick={() => resolve(f, "mine")}>Keep this computer's</button>
              <button disabled={!!busy} onClick={() => resolve(f, "theirs")}>Keep GitHub's</button>
            </div>
          ))}
        </div>
      )}

      <div className="vc-changes">
        {st.changes.length === 0 ? (
          <p className="vc-dim">
            {st.unsent ? "Your latest saves are on this computer only. Save to GitHub sends them." : "No changes since your last save to GitHub."}
          </p>
        ) : (
          st.changes.map((c) => (
            <div key={c.path} className={"vc-change " + c.change}>
              <span className="vc-tag">{WORD[c.change]}</span> {c.path}
            </div>
          ))
        )}
      </div>

      <form
        className="vc-row"
        onSubmit={(e) => {
          e.preventDefault();
          void run("save", async () => {
            await saveEditor();
            const r = await vcs.save(message);
            if (r.conflicts.length) return;
            setMessage("");
            return r.nothingToSave ? "Nothing new to save. GitHub is up to date." : "Saved to GitHub.";
          });
        }}
      >
        <input placeholder="What did you change? (e.g. added copper ore)" value={message} onChange={(e) => setMessage(e.target.value)} />
        <button className="play" type="submit" disabled={!!busy || st.conflicts.length > 0}>
          {busy === "save" ? "Saving…" : "⬆ Save to GitHub"}
        </button>
      </form>
      {note && <p className="vc-note">{note}</p>}
      {error && <p className="vc-error">{error}</p>}

      {log.length > 0 && (
        <>
          <h4>History</h4>
          <div className="vc-history">
            {log.map((e) => (
              <div key={e.id} className="vc-entry">
                <span>{e.message.split("\n")[0]}</span>
                <span className="vc-dim">
                  {e.author} · {ago(e.time)}
                </span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
