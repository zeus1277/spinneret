import { describe, it, expect } from "vitest";
import type { StateMachine } from "@engine/runtime";
import { addState, removeState, renameState, moveState, addTransition, updateTransition, removeTransition, setStart } from "../src/anim/smOps";

const empty = (): StateMachine => ({ start: "", states: [], transitions: [] });

describe("state machine ops", () => {
  it("adds states with unique names; the first becomes the start", () => {
    let sm = addState(empty(), "idle", "idle", 10, 20);
    sm = addState(sm, "idle", "run", 200, 20);
    expect(sm.states.map((s) => s.name)).toEqual(["idle", "idle 2"]);
    expect(sm.start).toBe("idle");
    expect(sm.states[1]).toEqual({ name: "idle 2", animation: "run", x: 200, y: 20 });
  });

  it("never changes its input", () => {
    const a = empty();
    addState(a, "idle", "idle", 0, 0);
    expect(a.states).toHaveLength(0);
  });

  it("adds transitions, but not duplicates or self-loops", () => {
    let sm = addState(addState(empty(), "idle", "idle", 0, 0), "run", "run", 100, 0);
    sm = addTransition(sm, "idle", "run");
    expect(addTransition(sm, "idle", "run")).toBe(sm);
    expect(addTransition(sm, "idle", "idle")).toBe(sm);
    sm = addTransition(sm, "*", "run");
    expect(sm.transitions).toEqual([
      { from: "idle", to: "run" },
      { from: "*", to: "run" },
    ]);
  });

  it("renaming a state updates its transitions and the start", () => {
    let sm = addState(addState(empty(), "idle", "idle", 0, 0), "run", "run", 100, 0);
    sm = addTransition(addTransition(sm, "idle", "run"), "run", "idle");
    sm = renameState(sm, "idle", "stand");
    expect(sm.start).toBe("stand");
    expect(sm.transitions).toEqual([
      { from: "stand", to: "run" },
      { from: "run", to: "stand" },
    ]);
    expect(renameState(sm, "stand", "run")).toBe(sm); // taken
  });

  it("removing a state drops its transitions and moves the start", () => {
    let sm = addState(addState(empty(), "idle", "idle", 0, 0), "run", "run", 100, 0);
    sm = addTransition(addTransition(sm, "idle", "run"), "*", "idle");
    sm = removeState(sm, "idle");
    expect(sm.states.map((s) => s.name)).toEqual(["run"]);
    expect(sm.transitions).toEqual([]);
    expect(sm.start).toBe("run");
  });

  it("moves states, edits/removes transitions, sets the start", () => {
    let sm = addState(addState(empty(), "idle", "idle", 0, 0), "run", "run", 100, 0);
    sm = addTransition(sm, "idle", "run");
    sm = moveState(sm, "run", 50, 60);
    expect(sm.states[1]).toMatchObject({ x: 50, y: 60 });
    sm = updateTransition(sm, 0, { condition: "moving", atEnd: true });
    expect(sm.transitions[0]).toEqual({ from: "idle", to: "run", condition: "moving", atEnd: true });
    sm = updateTransition(sm, 0, { condition: "", atEnd: false });
    expect(sm.transitions[0]).toEqual({ from: "idle", to: "run" });
    sm = setStart(sm, "run");
    expect(sm.start).toBe("run");
    expect(removeTransition(sm, 0).transitions).toEqual([]);
  });
});
