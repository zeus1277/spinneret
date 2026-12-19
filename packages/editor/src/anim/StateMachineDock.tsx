import { useRef, useState } from "react";
import { isPlayable, type AnimationTree, type SMState, type StateMachine } from "@engine/runtime";
import type { EditorStore } from "../state/editorStore";
import { useEditorState } from "../useStore";
import { addState, addTransition, moveState, removeState, removeTransition, renameState, setStart, updateState, updateTransition } from "./smOps";

const W = 120;
const H = 38;
const ANY = "*";

type Sel = { kind: "state"; name: string } | { kind: "transition"; index: number } | null;
type Pt = { x: number; y: number };

/** The State Machine panel: a graph of an AnimationTree's states and transitions. */
export function StateMachineDock({ store, tree, onClose }: { store: EditorStore; tree: AnimationTree; onClose(): void }) {
  useEditorState(store);
  const sm: StateMachine = tree.machine;
  const svgRef = useRef<SVGSVGElement>(null);
  const [pan, setPan] = useState<Pt>({ x: 40, y: 30 });
  const [sel, setSel] = useState<Sel>(null);
  const [drag, setDrag] = useState<{ name: string; pos: Pt } | null>(null);
  const [link, setLink] = useState<{ from: string; to: Pt } | null>(null);

  const target = tree.getNode(tree.target);
  const animNames = isPlayable(target) ? target.animationNames() : [];
  const setSm = (next: StateMachine) => next !== sm && store.setProp(tree, "machine", next);

  // "Any state" sits to the left of everything.
  const anyPos: Pt = sm.states.length
    ? { x: Math.min(...sm.states.map((s) => s.x)) - W - 60, y: Math.min(...sm.states.map((s) => s.y)) }
    : { x: 0, y: 0 };
  const posOf = (name: string): Pt => {
    if (name === ANY) return anyPos;
    if (drag?.name === name) return drag.pos;
    const s = sm.states.find((x) => x.name === name);
    return s ? { x: s.x, y: s.y } : { x: 0, y: 0 };
  };
  const toGraph = (e: { clientX: number; clientY: number }): Pt => {
    const r = svgRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left - pan.x, y: e.clientY - r.top - pan.y };
  };
  const stateAt = (p: Pt) =>
    [...sm.states].reverse().find((s) => {
      const q = posOf(s.name);
      return p.x >= q.x && p.x <= q.x + W && p.y >= q.y && p.y <= q.y + H;
    });

  const onStateDown = (e: React.PointerEvent, s: SMState | null) => {
    e.stopPropagation();
    const name = s?.name ?? ANY;
    if (e.shiftKey || !s) {
      // Draw a transition from here.
      setLink({ from: name, to: toGraph(e) });
      const move = (ev: PointerEvent) => setLink({ from: name, to: toGraph(ev) });
      const up = (ev: PointerEvent) => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        setLink(null);
        const hit = stateAt(toGraph(ev));
        if (hit && hit.name !== name) {
          const next = addTransition(sm, name, hit.name);
          setSm(next);
          const i = next.transitions.findIndex((t) => t.from === name && t.to === hit.name);
          setSel({ kind: "transition", index: i });
        }
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      return;
    }
    setSel({ kind: "state", name });
    const start = toGraph(e);
    const origin = { x: s.x, y: s.y };
    let pos = origin;
    const move = (ev: PointerEvent) => {
      const p = toGraph(ev);
      pos = { x: Math.round((origin.x + p.x - start.x) / 10) * 10, y: Math.round((origin.y + p.y - start.y) / 10) * 10 };
      setDrag({ name, pos });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setDrag(null);
      if (pos.x !== origin.x || pos.y !== origin.y) setSm(moveState(sm, name, pos.x, pos.y));
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const onBackgroundDown = (e: React.PointerEvent) => {
    setSel(null);
    const sx = e.clientX, sy = e.clientY, p0 = pan;
    const move = (ev: PointerEvent) => setPan({ x: p0.x + ev.clientX - sx, y: p0.y + ev.clientY - sy });
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    if (stateAt(toGraph(e))) return;
    const suggestion = animNames.find((n) => !sm.states.some((s) => s.animation === n)) ?? animNames[0] ?? "state";
    const name = prompt("New state name:", suggestion)?.trim();
    if (!name) return;
    const p = toGraph(e);
    const anim = animNames.includes(name) ? name : suggestion;
    const next = addState(sm, name, anim, p.x - W / 2, p.y - H / 2);
    setSm(next);
    setSel({ kind: "state", name: next.states[next.states.length - 1].name });
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const tag = (e.target as HTMLElement).tagName;
    if (tag === "INPUT" || tag === "SELECT" || !sel) return;
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      if (sel.kind === "state" && sel.name !== ANY) setSm(removeState(sm, sel.name));
      if (sel.kind === "transition") setSm(removeTransition(sm, sel.index));
      setSel(null);
    }
  };

  // ----- drawing -----
  const center = (name: string) => {
    const p = posOf(name);
    return { x: p.x + W / 2, y: p.y + H / 2 };
  };
  /** Where the line from a box's centre towards `to` leaves the box. */
  const edge = (c: Pt, to: Pt) => {
    const dx = to.x - c.x, dy = to.y - c.y;
    const f = Math.min(Math.abs(dx) > 1e-6 ? W / 2 / Math.abs(dx) : Infinity, Math.abs(dy) > 1e-6 ? H / 2 / Math.abs(dy) : Infinity, 1);
    return { x: c.x + dx * f, y: c.y + dy * f };
  };
  const arrows = sm.transitions.map((t, i) => {
    const a = center(t.from), b = center(t.to);
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len;
    const both = sm.transitions.some((u) => u.from === t.to && u.to === t.from);
    const off = both ? 7 : 0;
    const p1 = edge(a, b), p2 = edge(b, a);
    const s = { x: p1.x + nx * off, y: p1.y + ny * off }, e = { x: p2.x + nx * off, y: p2.y + ny * off };
    const m = { x: (s.x + e.x) / 2, y: (s.y + e.y) / 2 };
    const ux = (b.x - a.x) / len, uy = (b.y - a.y) / len;
    const head = `${m.x + ux * 6},${m.y + uy * 6} ${m.x - ux * 5 + nx * 5},${m.y - uy * 5 + ny * 5} ${m.x - ux * 5 - nx * 5},${m.y - uy * 5 - ny * 5}`;
    const label = [t.condition, t.atEnd ? "at end" : ""].filter(Boolean).join(" · ") || "never (add a condition)";
    const selected = sel?.kind === "transition" && sel.index === i;
    const idle = !t.condition && !t.atEnd;
    return (
      <g key={i} className={"sm-arrow" + (selected ? " selected" : "") + (idle ? " idle" : "")} onPointerDown={(ev) => (ev.stopPropagation(), setSel({ kind: "transition", index: i }))}>
        <line x1={s.x} y1={s.y} x2={e.x} y2={e.y} className="hit" />
        <line x1={s.x} y1={s.y} x2={e.x} y2={e.y} />
        <polygon points={head} />
        <text x={m.x + nx * 12} y={m.y + ny * 12 + 3} textAnchor="middle">
          {label}
        </text>
      </g>
    );
  });

  const selState = sel?.kind === "state" ? sm.states.find((s) => s.name === sel.name) : undefined;
  const selTrans = sel?.kind === "transition" ? sm.transitions[sel.index] : undefined;
  const params = tree.parameterNames();

  return (
    <section className="anim-dock sm-dock" tabIndex={0} onKeyDown={onKeyDown}>
      <div className="anim-bar">
        <b title={tree.getPath()}>🔀 {tree.name}</b>
        <span className="hint small">
          plays on <b>{tree.target}</b>
          {!isPlayable(target) && <span className="warn"> — not found or can't play animations (set Target in the Inspector)</span>}
        </span>
        <div className="spacer" />
        <span className="hint small">double-click: new state · Shift+drag from a state: transition · drag: move/pan · Del: delete</span>
        <button title="Close the State Machine panel" onClick={onClose}>
          ✕
        </button>
      </div>
      <div className="anim-body">
        <svg ref={svgRef} className="sm-canvas" onPointerDown={onBackgroundDown} onDoubleClick={onDoubleClick}>
          <defs>
            <pattern id="sm-grid" width="20" height="20" patternUnits="userSpaceOnUse" x={pan.x} y={pan.y}>
              <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#ffffff0d" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#sm-grid)" />
          <g transform={`translate(${pan.x},${pan.y})`}>
            {arrows}
            {link && (
              <line className="sm-link" x1={center(link.from).x} y1={center(link.from).y} x2={link.to.x} y2={link.to.y} />
            )}
            {sm.states.length > 0 && (
              <g className={"sm-state any" + (sel?.kind === "state" && sel.name === ANY ? " selected" : "")} onPointerDown={(e) => onStateDown(e, null)}>
                <rect x={anyPos.x} y={anyPos.y} width={W} height={H} rx={8} />
                <text x={anyPos.x + W / 2} y={anyPos.y + H / 2 + 4} textAnchor="middle">
                  Any state
                </text>
                <title>Drag from here to a state: that transition can happen from whatever state is playing</title>
              </g>
            )}
            {sm.states.map((s) => {
              const p = posOf(s.name);
              const missing = animNames.length > 0 && !animNames.includes(s.animation);
              return (
                <g
                  key={s.name}
                  className={"sm-state" + (s.name === sm.start ? " start" : "") + (sel?.kind === "state" && sel.name === s.name ? " selected" : "") + (missing ? " missing" : "")}
                  onPointerDown={(e) => onStateDown(e, s)}
                >
                  <rect x={p.x} y={p.y} width={W} height={H} rx={8} />
                  <text x={p.x + W / 2} y={p.y + 16} textAnchor="middle" className="name">
                    {s.name}
                  </text>
                  <text x={p.x + W / 2} y={p.y + 30} textAnchor="middle" className="anim">
                    ▶ {s.animation || "(none)"}
                  </text>
                </g>
              );
            })}
          </g>
          {sm.states.length === 0 && (
            <text x="50%" y="50%" textAnchor="middle" className="sm-empty">
              Double-click to add your first state (e.g. idle)
            </text>
          )}
        </svg>
        <div className="anim-key-editor">
          {selState ? (
            <>
              <div className="panel-title">
                State
                <div className="spacer" />
                <button title="Delete state (Del)" onClick={() => (setSm(removeState(sm, selState.name)), setSel(null))}>
                  🗑
                </button>
              </div>
              <div className="prop">
                <span>Name</span>
                <input
                  key={selState.name}
                  defaultValue={selState.name}
                  onBlur={(e) => {
                    const next = renameState(sm, selState.name, e.target.value);
                    setSm(next);
                    if (next !== sm) setSel({ kind: "state", name: e.target.value.trim() });
                  }}
                />
              </div>
              <div className="prop">
                <span>Animation</span>
                <select value={selState.animation} onChange={(e) => setSm(updateState(sm, selState.name, { animation: e.target.value }))}>
                  {!animNames.includes(selState.animation) && <option value={selState.animation}>{selState.animation || "(none)"}</option>}
                  {animNames.map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </div>
              <div className="prop">
                <span>Start</span>
                {sm.start === selState.name ? (
                  <span className="hint small">The game starts here</span>
                ) : (
                  <button onClick={() => setSm(setStart(sm, selState.name))}>Start here</button>
                )}
              </div>
            </>
          ) : selTrans ? (
            <>
              <div className="panel-title">
                {selTrans.from === ANY ? "Any state" : selTrans.from} → {selTrans.to}
                <div className="spacer" />
                <button title="Delete transition (Del)" onClick={() => (setSm(removeTransition(sm, sel!.kind === "transition" ? sel!.index : -1)), setSel(null))}>
                  🗑
                </button>
              </div>
              <div className="prop">
                <span>When</span>
                <input
                  key={`${sel!.kind === "transition" && sel!.index}-${selTrans.condition}`}
                  defaultValue={selTrans.condition ?? ""}
                  placeholder="e.g. moving  or  onFloor && !moving"
                  onBlur={(e) => sel?.kind === "transition" && setSm(updateTransition(sm, sel.index, { condition: e.target.value }))}
                  onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                />
              </div>
              <div className="prop">
                <span>At end</span>
                <label>
                  <input
                    type="checkbox"
                    checked={!!selTrans.atEnd}
                    onChange={(e) => sel?.kind === "transition" && setSm(updateTransition(sm, sel.index, { atEnd: e.target.checked }))}
                  />{" "}
                  wait for the animation to finish
                </label>
              </div>
              <div className="hint small sm-help">
                From a script: <code>tree.set("moving", true)</code>. <code>!</code> means "is false", <code>&amp;&amp;</code> joins conditions.
              </div>
            </>
          ) : (
            <div className="hint small sm-help">
              <b>Parameters</b>: {params.length ? params.join(", ") : "none yet"}
              <br />
              Set them from a script with <code>getNode&lt;AnimationTree&gt;("AnimationTree").set("name", true)</code>. The green state is where it starts.
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
