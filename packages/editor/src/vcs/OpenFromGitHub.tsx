import { useEffect, useState } from "react";
import { vcs, type Account, type Repo } from "./api";
import { SignIn } from "./SignIn";

/** Projects screen: pick one of your GitHub repos; it downloads into your projects folder and opens. */
export function OpenFromGitHub({ onClose }: { onClose: () => void }) {
  const [account, setAccount] = useState<Account | null>(null);
  const [repos, setRepos] = useState<Repo[] | null>(null);
  const [filter, setFilter] = useState("");
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    vcs.account().then(setAccount, (e) => setError(String(e.message ?? e)));
  }, []);
  useEffect(() => {
    if (account?.signedIn) vcs.repos().then(setRepos, (e) => setError(String(e.message ?? e)));
  }, [account?.signedIn]);

  const open = async (r: Repo) => {
    setBusy(r.fullName);
    setError(undefined);
    try {
      await vcs.clone(r);
      location.reload();
    } catch (e) {
      setBusy(undefined);
      setError(String((e as Error).message ?? e));
    }
  };

  const shown = (repos ?? []).filter((r) => r.fullName.toLowerCase().includes(filter.toLowerCase()));
  return (
    <div className="vc-overlay" onClick={onClose}>
      <div className="vc-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="vc-dialog-head">
          <b>Open from GitHub</b>
          <div className="spacer" />
          {account?.signedIn && (
            <span className="vc-dim">
              {account.login} ·{" "}
              <button className="pm-link" onClick={() => vcs.signOut().then(setAccount)}>
                sign out
              </button>
            </span>
          )}
          <button className="vc-x" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        {!account ? null : !account.signedIn ? (
          <SignIn account={account} onSignedIn={setAccount} />
        ) : (
          <>
            <input className="vc-filter" placeholder="Find a repo" value={filter} onChange={(e) => setFilter(e.target.value)} autoFocus />
            <div className="vc-repos">
              {repos === null && <p className="vc-dim">Getting your repos…</p>}
              {repos?.length === 0 && <p className="vc-dim">You don't have any repos yet.</p>}
              {shown.map((r) => (
                <div key={r.fullName} className="pm-row" onClick={() => !busy && open(r)}>
                  <span className={"pm-badge " + (r.private ? "3d" : "2d")}>{r.private ? "Private" : "Public"}</span>
                  <div>
                    <b>{r.name}</b>
                    <div className="pm-path">{busy === r.fullName ? "Downloading…" : r.description || r.fullName}</div>
                  </div>
                </div>
              ))}
            </div>
            <p className="vc-dim">It downloads into your projects folder and opens. Your changes go back with Save to GitHub in the Version control tab.</p>
          </>
        )}
        {error && <p className="vc-error">{error}</p>}
      </div>
    </div>
  );
}
