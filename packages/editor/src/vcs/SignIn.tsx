import { useEffect, useRef, useState } from "react";
import { NEW_TOKEN_URL, vcs, type Account, type DeviceCode } from "./api";

/** Sign in to GitHub: with a code (when Spinneret's GitHub app is set up) or by pasting a token. */
export function SignIn({ account, onSignedIn }: { account: Account; onSignedIn: (a: Account) => void }) {
  const [token, setToken] = useState("");
  const [code, setCode] = useState<DeviceCode | null>(null);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const timer = useRef<number>();
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const startCode = async () => {
    setError(undefined);
    try {
      const c = await vcs.startCode();
      setCode(c);
      window.open(c.verificationUri, "_blank");
      let wait = c.interval * 1000;
      const poll = async () => {
        const r = await vcs.pollCode(c.deviceCode).catch((e) => ({ error: String(e.message ?? e) }));
        if ("signedIn" in r) return onSignedIn(r);
        if ("error" in r) return setError(r.error), setCode(null);
        if (r.slowDown) wait += 5000;
        timer.current = window.setTimeout(poll, wait);
      };
      timer.current = window.setTimeout(poll, wait);
    } catch (e) {
      setError(String((e as Error).message ?? e));
    }
  };

  const useToken = async () => {
    setBusy(true);
    setError(undefined);
    try {
      onSignedIn(await vcs.signInWithToken(token));
    } catch (e) {
      setError(String((e as Error).message ?? e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="vc-signin">
      <h3>Sign in to GitHub</h3>
      {account.canUseCode && (
        <div className="vc-step">
          {code ? (
            <>
              <p>
                On the GitHub page that opened, enter this code:
              </p>
              <div className="vc-code">{code.userCode}</div>
              <p className="vc-dim">
                Page didn't open? Go to <a href={code.verificationUri} target="_blank" rel="noreferrer">{code.verificationUri}</a>. Waiting for GitHub…
              </p>
            </>
          ) : (
            <button className="play" onClick={startCode}>
              Sign in with GitHub
            </button>
          )}
          <p className="vc-or">or paste a token</p>
        </div>
      )}
      <ol className="vc-dim">
        <li>
          <a href={NEW_TOKEN_URL} target="_blank" rel="noreferrer">
            Make a token on GitHub
          </a>{" "}
          (it's filled in: pick how long it lasts, then <b>Generate token</b>).
        </li>
        <li>Copy it and paste it here.</li>
      </ol>
      <form
        className="vc-row"
        onSubmit={(e) => {
          e.preventDefault();
          if (token.trim()) void useToken();
        }}
      >
        <input type="password" placeholder="ghp_…" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" />
        <button type="submit" disabled={busy || !token.trim()}>
          {busy ? "Checking…" : "Sign in"}
        </button>
      </form>
      {error && <p className="vc-error">{error}</p>}
    </div>
  );
}
