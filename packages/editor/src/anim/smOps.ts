import type { SMTransition, StateMachine } from "@engine/runtime";

/** Edits to an AnimationTree's state machine. Each returns a new machine and never changes its input. */

const clone = (sm: StateMachine): StateMachine => structuredClone(sm);

function uniqueName(sm: StateMachine, name: string) {
  const taken = (n: string) => n === "*" || sm.states.some((s) => s.name === n);
  if (!taken(name)) return name;
  let i = 2;
  while (taken(`${name} ${i}`)) i++;
  return `${name} ${i}`;
}

export function addState(sm: StateMachine, name: string, animation: string, x: number, y: number): StateMachine {
  const out = clone(sm);
  const n = uniqueName(sm, name.trim() || "state");
  out.states.push({ name: n, animation, x: Math.round(x), y: Math.round(y) });
  if (!out.start) out.start = n;
  return out;
}

export function removeState(sm: StateMachine, name: string): StateMachine {
  const out = clone(sm);
  out.states = out.states.filter((s) => s.name !== name);
  out.transitions = out.transitions.filter((t) => t.from !== name && t.to !== name);
  if (out.start === name) out.start = out.states[0]?.name ?? "";
  return out;
}

export function renameState(sm: StateMachine, from: string, to: string): StateMachine {
  to = to.trim();
  if (!to || to === from || to === "*" || sm.states.some((s) => s.name === to)) return sm;
  const out = clone(sm);
  for (const s of out.states) if (s.name === from) s.name = to;
  for (const t of out.transitions) {
    if (t.from === from) t.from = to;
    if (t.to === from) t.to = to;
  }
  if (out.start === from) out.start = to;
  return out;
}

export function updateState(sm: StateMachine, name: string, patch: { animation?: string }): StateMachine {
  const out = clone(sm);
  const s = out.states.find((x) => x.name === name);
  if (!s) return sm;
  if (patch.animation !== undefined) s.animation = patch.animation;
  return out;
}

export function moveState(sm: StateMachine, name: string, x: number, y: number): StateMachine {
  const out = clone(sm);
  const s = out.states.find((x) => x.name === name);
  if (!s) return sm;
  s.x = Math.round(x);
  s.y = Math.round(y);
  return out;
}

export function addTransition(sm: StateMachine, from: string, to: string): StateMachine {
  if (from === to || sm.transitions.some((t) => t.from === from && t.to === to)) return sm;
  const out = clone(sm);
  out.transitions.push({ from, to });
  return out;
}

export function updateTransition(sm: StateMachine, index: number, patch: Partial<Pick<SMTransition, "condition" | "atEnd">>): StateMachine {
  const out = clone(sm);
  const t = out.transitions[index];
  if (!t) return sm;
  if (patch.condition !== undefined) {
    if (patch.condition.trim()) t.condition = patch.condition.trim();
    else delete t.condition;
  }
  if (patch.atEnd !== undefined) {
    if (patch.atEnd) t.atEnd = true;
    else delete t.atEnd;
  }
  return out;
}

export function removeTransition(sm: StateMachine, index: number): StateMachine {
  if (!sm.transitions[index]) return sm;
  const out = clone(sm);
  out.transitions.splice(index, 1);
  return out;
}

export function setStart(sm: StateMachine, name: string): StateMachine {
  if (!sm.states.some((s) => s.name === name)) return sm;
  return { ...clone(sm), start: name };
}
