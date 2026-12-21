import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { propsOf, type AnimationLibrary, type Ease } from "@engine/runtime";
import type { EditorStore } from "../state/editorStore";
import { useEditorState } from "../useStore";
import { PropEditor } from "../panels/InspectorPanel";
import type { AnimEdit } from "./animEdit";
import { addAnimation, addSoundKey, isSoundFile, moveKey, removeAnimation, removeKey, removeTrack, renameAnimation, setAnimMeta, setKey } from "./ops";
import { getDraggedPath, isDraggingPath } from "../dnd";

const SNAP = 0.05;
const EASES: { id: Ease; label: string }[] = [
  { id: "linear", label: "Linear" },
  { id: "inOut", label: "Ease in-out" },
  { id: "in", label: "Ease in" },
  { id: "out", label: "Ease out" },
  { id: "step", label: "Step (jump)" },
];

const snap = (t: number, free: boolean) => (free ? Math.round(t * 1000) / 1000 : Math.round(t / SNAP) * SNAP);

/** The Animation panel: a timeline for the pinned AnimationPlayer. */
export function AnimationDock({ store, anim: edit, files }: { store: EditorStore; anim: AnimEdit; files: string[] }) {
  useEditorState(store); // re-render on undo/redo and other scene changes
  const s = useSyncExternalStore(edit.subscribe, edit.getState);
  const player = s.player!;
  const lib: AnimationLibrary = player.animations;
  const a = lib[s.anim];
  const laneRef = useRef<HTMLDivElement>(null);
  const [dragKey, setDragKey] = useState<{ track: number; key: number; t: number } | null>(null);

  const setLib = (next: AnimationLibrary) => {
    if (next !== lib) store.setProp(player, "animations", next);
  };

  // Keys changed (edit, undo) → show the new pose. Player removed from the scene → close.
  useEffect(() => {
    if (!player.isInside(store.getState().root)) return edit.close();
    if (s.anim && !lib[s.anim]) edit.setAnim(Object.keys(lib)[0] ?? "");
    else edit.refresh();
  }, [lib]);

  // ▶ preview
  useEffect(() => {
    if (!s.playing) return;
    let last = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const st = edit.getState();
      const cur = st.player?.animations[st.anim];
      if (!cur) return edit.setPlaying(false);
      let t = st.time + ((now - last) / 1000) * (st.player!.speedScale || 1);
      last = now;
      if (t >= cur.length) {
        if (cur.loop) t %= cur.length;
        else {
          edit.seek(cur.length);
          return edit.setPlaying(false);
        }
      }
      edit.seek(t);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [s.playing]);

  const timeAt = (clientX: number, free: boolean) => {
    const r = laneRef.current!.getBoundingClientRect();
    const t = ((clientX - r.left) / Math.max(1, r.width)) * (a?.length ?? 1);
    return Math.max(0, Math.min(a?.length ?? 0, snap(t, free)));
  };

  const scrub = (e: React.PointerEvent) => {
    if (!a) return;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    edit.setPlaying(false);
    edit.seek(timeAt(e.clientX, e.altKey));
    const move = (ev: PointerEvent) => edit.seek(timeAt(ev.clientX, ev.altKey));
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const grabKey = (e: React.PointerEvent, track: number, key: number) => {
    e.stopPropagation();
    edit.select({ track, key });
    const t0 = a.tracks[track].keys[key].t;
    let t = t0;
    setDragKey({ track, key, t });
    const move = (ev: PointerEvent) => {
      t = timeAt(ev.clientX, ev.altKey);
      setDragKey({ track, key, t });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setDragKey(null);
      if (Math.abs(t - t0) < 1e-9) return;
      const next = moveKey(lib, s.anim, track, key, t);
      const idx = next[s.anim].tracks[track].keys.findIndex((k) => Math.abs(k.t - t) < 1e-9);
      setLib(next);
      edit.select({ track, key: Math.max(0, idx) });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const typing = (e.target as HTMLElement).tagName === "INPUT" || (e.target as HTMLElement).tagName === "SELECT";
    if (typing) return;
    if ((e.key === "Delete" || e.key === "Backspace") && s.selectedKey) {
      e.preventDefault();
      setLib(removeKey(lib, s.anim, s.selectedKey.track, s.selectedKey.key));
      edit.select(null);
    }
    if (e.key === " ") {
      e.preventDefault();
      edit.setPlaying(!s.playing);
    }
  };

  const base = player.parent;
  const sel = s.selectedKey && a?.tracks[s.selectedKey.track]?.keys[s.selectedKey.key] ? s.selectedKey : null;
  const selTrack = sel ? a.tracks[sel.track] : null;
  const selNode = selTrack && base ? base.getNode(selTrack.path) : null;
  const selDef = selNode ? propsOf(selNode).find((d) => d.name === selTrack!.prop) : undefined;
  const pct = (t: number) => `${a && a.length ? (t / a.length) * 100 : 0}%`;
  const ticks = a ? Array.from({ length: Math.floor(a.length / 0.25 + 1e-6) + 1 }, (_, i) => i * 0.25) : [];

  return (
    <section className="anim-dock" tabIndex={0} onKeyDown={onKeyDown}>
      <div className="anim-bar">
        <b title={player.getPath()}>🎬 {player.name}</b>
        <select value={s.anim} onChange={(e) => edit.setAnim(e.target.value)}>
          {!a && <option value="">(no animations)</option>}
          {Object.keys(lib).map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
        <button
          title="New animation"
          onClick={() => {
            const name = prompt("Animation name:", "idle")?.trim();
            if (!name) return;
            const next = addAnimation(lib, name);
            setLib(next);
            edit.setAnim(Object.keys(next).find((k) => !lib[k])!);
          }}
        >
          ＋
        </button>
        <button
          title="Rename animation"
          disabled={!a}
          onClick={() => {
            const to = prompt("Rename to:", s.anim)?.trim();
            if (!to || to === s.anim) return;
            if (lib[to]) return alert(`There's already an animation called "${to}".`);
            setLib(renameAnimation(lib, s.anim, to));
            if (player.autoplay === s.anim) store.setProp(player, "autoplay", to);
            edit.setAnim(to);
          }}
        >
          ✎
        </button>
        <button
          title="Delete animation"
          disabled={!a}
          onClick={() => confirm(`Delete the animation "${s.anim}"?`) && setLib(removeAnimation(lib, s.anim))}
        >
          🗑
        </button>
        {a && (
          <>
            <span className="sep" />
            <button title="Back to start" onClick={() => (edit.setPlaying(false), edit.seek(0))}>
              ⏮
            </button>
            <button className={s.playing ? "on" : ""} title="Preview (Space)" onClick={() => edit.setPlaying(!s.playing)}>
              {s.playing ? "⏸" : "▶"}
            </button>
            <span className="anim-time">{s.time.toFixed(2)}s</span>
            <span className="sep" />
            <label title="How long the animation is, in seconds">
              Length{" "}
              <input
                type="number"
                min={0.05}
                step={0.05}
                value={a.length}
                onChange={(e) => +e.target.value > 0 && setLib(setAnimMeta(lib, s.anim, { length: +e.target.value }))}
              />
            </label>
            <label title="Start over when it reaches the end">
              <input type="checkbox" checked={a.loop} onChange={(e) => setLib(setAnimMeta(lib, s.anim, { loop: e.target.checked }))} /> Loop
            </label>
            <label title="Start playing this when the game starts">
              <input
                type="checkbox"
                checked={player.autoplay === s.anim}
                onChange={(e) => store.setProp(player, "autoplay", e.target.checked ? s.anim : "")}
              />{" "}
              Autoplay
            </label>
          </>
        )}
        <div className="spacer" />
        <button title="Close the Animation panel (puts the scene back as it was)" onClick={() => edit.close()}>
          ✕
        </button>
      </div>

      {!a ? (
        <div className="hint anim-empty">Click ＋ to make an animation, then select a node and click 🔑 next to a property to key it.</div>
      ) : (
        <div className="anim-body">
          <div className="anim-grid">
            <div className="anim-names">
              <div className="anim-ruler-spacer" />
              {a.tracks.map((tr, i) => {
                const target = base?.getNode(tr.path);
                const missing = tr.prop !== "@sound" && (!target || !propsOf(target).some((d) => d.name === tr.prop));
                return (
                  <div key={i} className={"anim-track-name" + (missing ? " missing" : "")} title={missing ? "This node or property no longer exists" : tr.path}>
                    <span>
                      {tr.prop === "@sound" ? "🔊 Sounds" : `${tr.path === "." ? base?.name : tr.path.split("/").pop()} › ${tr.prop}`}
                    </span>
                    <span className="badge" title="Remove track" onClick={() => setLib(removeTrack(lib, s.anim, i))}>
                      ✕
                    </span>
                  </div>
                );
              })}
              {a.tracks.length === 0 && <div className="hint small anim-hint">Select a node, then click 🔑 next to a property in the Inspector to add a key at the playhead.</div>}
            </div>
            <div
              className="anim-lanes"
              ref={laneRef}
              title="Drag a sound file here from the FileSystem to play it at that moment"
              onDragOver={(e) => {
                if (isDraggingPath(e)) {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "copy";
                }
              }}
              onDrop={(e) => {
                const path = getDraggedPath(e);
                if (!path || !isSoundFile(path) || !a) return;
                e.preventDefault();
                setLib(addSoundKey(lib, s.anim, timeAt(e.clientX, e.altKey), path));
              }}
            >
              <div className="anim-ruler" onPointerDown={scrub}>
                {ticks.map((t) => (
                  <span key={t} className={"tick" + (Math.abs(t - Math.round(t)) < 1e-6 ? " major" : "")} style={{ left: pct(t) }}>
                    {Math.abs(t - Math.round(t)) < 1e-6 ? `${Math.round(t)}s` : ""}
                  </span>
                ))}
              </div>
              {a.tracks.map((tr, ti) => (
                <div key={ti} className="anim-lane" onPointerDown={scrub}>
                  {tr.keys.map((k, ki) => {
                    const dragging = dragKey && dragKey.track === ti && dragKey.key === ki;
                    const selected = sel && sel.track === ti && sel.key === ki;
                    return (
                      <span
                        key={ki}
                        className={"anim-key" + (selected ? " selected" : "")}
                        style={{ left: pct(dragging ? dragKey!.t : k.t) }}
                        title={tr.prop === "@sound" ? `🔊 ${String(k.v).split("/").pop()} at ${k.t.toFixed(2)}s` : `${k.t.toFixed(2)}s`}
                        onPointerDown={(e) => grabKey(e, ti, ki)}
                        onDoubleClick={() => edit.seek(k.t)}
                      />
                    );
                  })}
                </div>
              ))}
              <div className="anim-playhead" style={{ left: pct(s.time) }} />
            </div>
          </div>
          <div className="anim-key-editor">
            {sel && selTrack ? (
              <>
                <div className="panel-title">
                  Key at {selTrack.keys[sel.key].t.toFixed(2)}s
                  <div className="spacer" />
                  <button title="Delete key (Del)" onClick={() => (setLib(removeKey(lib, s.anim, sel.track, sel.key)), edit.select(null))}>
                    🗑
                  </button>
                </div>
                <div className="prop">
                  <span>{selTrack.prop}</span>
                  {selTrack.prop === "@sound" ? (
                    <select value={String(selTrack.keys[sel.key].v)} onChange={(e) => setLib(setKey(lib, s.anim, sel.track, sel.key, { v: e.target.value }))}>
                      {files.filter(isSoundFile).map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                    </select>
                  ) : selDef && selNode ? (
                    <PropEditor
                      node={selNode}
                      def={selDef}
                      files={files}
                      value={selTrack.keys[sel.key].v}
                      onChange={(v) => setLib(setKey(lib, s.anim, sel.track, sel.key, { v }))}
                    />
                  ) : (
                    <span className="hint small">{JSON.stringify(selTrack.keys[sel.key].v)}</span>
                  )}
                </div>
                <div className="prop">
                  <span>To next key</span>
                  <select
                    value={selTrack.keys[sel.key].ease ?? "linear"}
                    onChange={(e) => setLib(setKey(lib, s.anim, sel.track, sel.key, { ease: e.target.value as Ease }))}
                  >
                    {EASES.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.label}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            ) : (
              <div className="hint small">
                Click a ◆ key to edit it. Drag keys to move them (Alt = no snapping). Click the ruler to move the playhead.
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
