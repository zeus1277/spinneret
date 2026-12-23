import { useEffect, useState } from "react";
import { checkForUpdate, isDesktop, tauriApi, type UpdateOffer } from "./updates";

/** Checks once when the desktop app starts; or on demand (Help ▸ Check for updates) through this event. */
export const CHECK_UPDATES_EVENT = "spinneret:check-updates";

/** The "new version available" pop-up. Shows nothing outside the desktop app. */
export function UpdatePopup() {
  const [offer, setOffer] = useState<UpdateOffer | null>(null);
  const [note, setNote] = useState<string>(); // "You're up to date" after asking by hand
  const [busy, setBusy] = useState<number | null>(null); // download progress 0–1, -1 unknown
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (!isDesktop()) return;
    const look = async (byHand: boolean) => {
      const found = await checkForUpdate(await tauriApi());
      setOffer(found);
      if (!found && byHand) setNote("You have the newest Spinneret.");
    };
    void look(false);
    const onAsk = () => void look(true);
    window.addEventListener(CHECK_UPDATES_EVENT, onAsk);
    return () => window.removeEventListener(CHECK_UPDATES_EVENT, onAsk);
  }, []);

  if (note && !offer)
    return (
      <div className="update-popup" role="dialog">
        <div className="update-title">No updates</div>
        <p>{note}</p>
        <div className="update-buttons">
          <button onClick={() => setNote(undefined)}>OK</button>
        </div>
      </div>
    );
  if (!offer) return null;

  const start = () => {
    setError(undefined);
    setBusy(0);
    offer.update(setBusy).catch((e) => {
      setBusy(null);
      setError(`The update didn't finish (${String(e?.message ?? e)}). Check your internet and try again.`);
    });
  };
  return (
    <div className="update-popup" role="dialog" aria-label="Update available">
      <div className="update-title">Spinneret {offer.next} is available</div>
      <p className="update-sub">You have {offer.current}.</p>
      {offer.notes && <p className="update-notes">{offer.notes}</p>}
      {busy !== null ? (
        <div className="update-progress">
          <div className="update-bar" style={{ width: busy < 0 ? "100%" : `${Math.round(busy * 100)}%` }} />
          <span>{busy >= 1 || busy < 0 ? "Installing… Spinneret restarts by itself." : `Downloading… ${Math.round(busy * 100)}%`}</span>
        </div>
      ) : (
        <div className="update-buttons">
          <button onClick={() => setOffer(null)}>Later</button>
          <button className="primary" onClick={start}>
            Update now
          </button>
        </div>
      )}
      {error && <p className="update-error">{error}</p>}
    </div>
  );
}
