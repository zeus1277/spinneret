import { useEffect, useState, useSyncExternalStore } from "react";
import * as THREE from "three";
import { AnimationPlayer, getPropValue, propsOf, type Node, type PropDef, type MeshShape, type UniformDef } from "@engine/runtime";
import type { AnimEdit } from "../anim/animEdit";
import { insertKey, trackPath } from "../anim/ops";
import type { EditorStore } from "../state/editorStore";
import { useEditorState } from "../useStore";
import type { ProjectActions } from "../App";
import { isScriptFile } from "../scripting/silk";

function round(n: number) {
  return Math.round(n * 1000) / 1000;
}

/** A number box that only commits valid numbers, so typing "-" or "1." doesn't break things. */
function NumberInput({ value, onChange, label }: { value: number; onChange(v: number): void; label?: string }) {
  const [text, setText] = useState(String(round(value)));
  useEffect(() => setText(String(round(value))), [value]);
  return (
    <label className={"num" + (label ? " axis-" + label.toLowerCase() : "")}>
      {label && <span>{label}</span>}
      <input
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          const v = parseFloat(e.target.value);
          if (Number.isFinite(v)) onChange(v);
        }}
        onBlur={() => setText(String(round(value)))}
      />
    </label>
  );
}

/** Linear 0–1 colour numbers → "#rrggbb" for a colour picker. */
function toHex(v: unknown): string {
  if (typeof v === "string") return v.slice(0, 7);
  const a = Array.isArray(v) ? v : [1, 1, 1];
  return "#" + new THREE.Color().setRGB(Number(a[0]) || 0, Number(a[1]) || 0, Number(a[2]) || 0).getHexString();
}

/** One row per uniform in the sprite's shader, with an editor that fits its type. */
function ShaderParamsEditor({ node, value, onChange }: { node: Node; value: Record<string, unknown>; onChange(v: unknown): void }) {
  const sprite = node as Node & { shaderUniforms?(): UniformDef[]; shaderLoaded?: Promise<void>; shader?: string };
  const [, bump] = useState(0);
  useEffect(() => {
    let live = true;
    void sprite.shaderLoaded?.then(() => live && bump((n) => n + 1));
    return () => {
      live = false;
    };
  }, [sprite, sprite.shader]);
  const uniforms = sprite.shaderUniforms?.() ?? [];
  if (!sprite.shader) return <span className="hint small">Pick a shader file above</span>;
  if (!uniforms.length) return <span className="hint small">This shader has no settings</span>;
  const set = (name: string, v: unknown) => onChange({ ...value, [name]: v });
  return (
    <div className="shader-params">
      {uniforms.map((u) => {
        const cur = u.name in value ? value[u.name] : u.default;
        const changed = u.name in value;
        let field: React.ReactNode;
        if (u.type === "bool") field = <input type="checkbox" checked={!!cur} onChange={(e) => set(u.name, e.target.checked)} />;
        else if (u.color) field = <input type="color" value={toHex(cur)} onChange={(e) => set(u.name, e.target.value)} />;
        else if (u.type === "float" || u.type === "int")
          field = <NumberInput value={Number(cur) || 0} onChange={(n) => set(u.name, u.type === "int" ? Math.round(n) : n)} />;
        else {
          const arr = Array.isArray(cur) ? (cur as number[]) : [];
          field = (
            <div className="vec3">
              {["X", "Y", "Z", "W"].slice(0, Number(u.type.slice(3))).map((axis, i) => (
                <NumberInput key={axis} label={axis} value={arr[i] ?? 0} onChange={(n) => set(u.name, Array.from({ length: Number(u.type.slice(3)) }, (_, j) => (j === i ? n : arr[j] ?? 0)))} />
              ))}
            </div>
          );
        }
        return (
          <div className="shader-param" key={u.name}>
            <span title={u.type}>{u.name}</span>
            {field}
            {changed && (
              <button className="small" title="Back to the shader's default" onClick={() => {
                const next = { ...value };
                delete next[u.name];
                onChange(next);
              }}>↺</button>
            )}
          </div>
        );
      })}
    </div>
  );
}

type EditorProps = { def: PropDef; value: unknown; onChange(v: unknown): void; files: string[] };

/** A UI node's style: each look on its own row; empty rows keep the node's own look (or the theme's). */
function StyleEditor({ value, onChange }: { value: unknown; onChange(v: unknown): void }) {
  const v = JSON.parse(JSON.stringify(value ?? {})) as Record<string, unknown>;
  const set = (k: string, x: unknown) => {
    const next = { ...v };
    if (x === undefined || x === "" || x === null) delete next[k];
    else next[k] = x;
    onChange(next);
  };
  const colorRow = (k: string, label: string) => (
    <div className="style-row" key={k}>
      <span>{label}</span>
      {v[k] !== undefined ? (
        <>
          <input type="color" value={toHex(v[k])} onChange={(e) => set(k, e.target.value)} />
          <span className="x" title="Clear" onClick={() => set(k, undefined)}>×</span>
        </>
      ) : (
        <button className="small" onClick={() => set(k, k === "textColor" ? "#ffffff" : "#334466")}>set</button>
      )}
    </div>
  );
  const numRow = (k: string, label: string, start: number) => (
    <div className="style-row" key={k}>
      <span>{label}</span>
      {v[k] !== undefined ? (
        <>
          <NumberInput value={v[k] as number} onChange={(n) => set(k, n)} />
          <span className="x" title="Clear" onClick={() => set(k, undefined)}>×</span>
        </>
      ) : (
        <button className="small" onClick={() => set(k, start)}>set</button>
      )}
    </div>
  );
  return (
    <div className="style-editor">
      {colorRow("background", "Background")}
      {colorRow("textColor", "Text")}
      {colorRow("borderColor", "Border")}
      {numRow("borderWidth", "Border width", 1)}
      {numRow("radius", "Rounded", 8)}
      {numRow("padding", "Padding", 8)}
      {numRow("fontSize", "Text size", 18)}
      <div className="style-row">
        <span>Font</span>
        <input value={(v.font as string) ?? ""} placeholder="(normal)" onChange={(e) => set("font", e.target.value)} />
      </div>
      <div className="style-row">
        <span>Bold</span>
        <select value={v.bold === undefined ? "" : v.bold ? "yes" : "no"} onChange={(e) => set("bold", e.target.value === "" ? undefined : e.target.value === "yes")}>
          <option value="">(normal)</option>
          <option value="yes">yes</option>
          <option value="no">no</option>
        </select>
      </div>
      <div className="style-row">
        <span>Shadow</span>
        <select value={(v.shadow as string) ?? ""} onChange={(e) => set("shadow", e.target.value || undefined)}>
          <option value="">(normal)</option>
          <option value="none">none</option>
          <option value="soft">soft</option>
          <option value="strong">strong</option>
        </select>
      </div>
      {numRow("opacity", "Opacity", 1)}
    </div>
  );
}

export function PropEditor({ def, value, onChange, files, node }: EditorProps & { node: Node }) {
  switch (def.kind) {
    case "layers": {
      // 16 collision layers as a grid of toggles (bit flags).
      const bits = Number(value ?? 0);
      return (
        <div className="layer-grid" title="Click to toggle a layer. Things touch when each one's mask includes the other's layer.">
          {Array.from({ length: 16 }, (_, i) => (
            <button key={i} className={bits & (1 << i) ? "on" : ""} onClick={() => onChange((bits ^ (1 << i)) >>> 0)}>
              {i + 1}
            </button>
          ))}
        </div>
      );
    }
    case "shaderParams":
      return <ShaderParamsEditor node={node} value={(value as Record<string, unknown>) ?? {}} onChange={onChange} />;
    case "animations": {
      const n = Object.keys((value as object) ?? {}).length;
      return <span className="hint small">{n} animation{n === 1 ? "" : "s"} — edit in the Animation panel below</span>;
    }
    case "statemachine": {
      const n = ((value as { states?: unknown[] })?.states ?? []).length;
      return <span className="hint small">{n} state{n === 1 ? "" : "s"} — edit in the State Machine panel below</span>;
    }
    case "cells": {
      const n = Array.isArray(value) ? value.length : 0;
      return <span className="hint small">{n ? `${n} tiles painted` : "empty"} — paint in the 2D view</span>;
    }
    case "animation": {
      const names = (node as unknown as { animationNames?: () => string[] }).animationNames?.() ?? [];
      const v = String(value ?? "");
      return (
        <select value={v} onChange={(e) => onChange(e.target.value)}>
          {!names.includes(v) && <option value={v}>{v || "(none)"}</option>}
          {names.map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
      );
    }
    case "file": {
      const exts = def.options ?? [];
      const choices = files.filter((f) => exts.length === 0 || exts.some((x) => f.toLowerCase().endsWith(x)));
      const v = (value as string) ?? "";
      return (
        <select value={v} onChange={(e) => onChange(e.target.value)}>
          <option value="">(none)</option>
          {v && !choices.includes(v) && <option>{v}</option>}
          {choices.map((f) => (
            <option key={f}>{f}</option>
          ))}
        </select>
      );
    }
    case "style":
      return <StyleEditor value={value} onChange={onChange} />;
    case "vector3": {
      const v = value as number[];
      return (
        <div className="vec3">
          {["X", "Y", "Z"].map((axis, i) => (
            <NumberInput
              key={axis}
              label={axis}
              value={v[i]}
              onChange={(n) => onChange(v.map((old, j) => (j === i ? n : old)))}
            />
          ))}
        </div>
      );
    }
    case "vector2": {
      const v = (value as number[]) ?? [0, 0];
      return (
        <div className="vec3">
          {["X", "Y"].map((axis, i) => (
            <NumberInput
              key={axis}
              label={axis}
              value={v[i]}
              onChange={(n) => onChange(v.map((old, j) => (j === i ? n : old)))}
            />
          ))}
        </div>
      );
    }
    case "number":
      return <NumberInput value={value as number} onChange={onChange} />;
    case "boolean":
      return <input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} />;
    case "color":
      return <input type="color" value={value as string} onChange={(e) => onChange(e.target.value)} />;
    case "shape": {
      const sh = value as { kind: string; size: number[] };
      const labels = sh.kind === "box" ? ["W", "H", "D"] : sh.kind === "capsule" ? ["Ø", "H"] : ["Ø"];
      return (
        <div className="shape">
          <select value={sh.kind} onChange={(e) => onChange({ ...sh, kind: e.target.value })}>
            {(def.options ?? []).map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
          <div className="vec3">
            {labels.map((label, i) => (
              <NumberInput
                key={label}
                label={label}
                value={sh.size[i]}
                onChange={(n) => onChange({ ...sh, size: sh.size.map((old, j) => (j === i ? Math.max(0.01, n) : old)) })}
              />
            ))}
          </div>
        </div>
      );
    }
    case "shape2d": {
      const sh = value as { kind: string; size: number[] };
      const labels = sh.kind === "rect" ? ["W", "H"] : sh.kind === "capsule" ? ["Ø", "H"] : ["Ø"];
      return (
        <div className="shape">
          <select value={sh.kind} onChange={(e) => onChange({ ...sh, kind: e.target.value })}>
            {(def.options ?? []).map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
          <div className="vec3">
            {labels.map((label, i) => (
              <NumberInput
                key={label}
                label={label}
                value={sh.size[i]}
                onChange={(n) => onChange({ ...sh, size: sh.size.map((old, j) => (j === i ? Math.max(1, n) : old)) })}
              />
            ))}
          </div>
        </div>
      );
    }
    case "mesh": {
      const m = value as MeshShape;
      return (
        <div className="mesh">
          <select value={m.kind} onChange={(e) => onChange({ ...m, kind: e.target.value })}>
            {(def.options ?? []).map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
          <NumberInput label="Size" value={m.size} onChange={(size) => onChange({ ...m, size: Math.max(0.01, size) })} />
        </div>
      );
    }
    case "enum":
      return (
        <select value={value as string} onChange={(e) => onChange(e.target.value)}>
          {(def.options ?? []).map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      );
    default:
      return <input value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />;
  }
}

function labelOf(name: string) {
  const spaced = name.replace(/([a-z])([A-Z])/g, "$1 $2");
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/** Property kinds the Animation panel can key. */
const KEYABLE = new Set<PropDef["kind"]>(["number", "vector2", "vector3", "color", "boolean", "enum", "string", "animation", "file"]);
const noAnim = { subscribe: () => () => {}, getState: () => null };

export function InspectorPanel({
  store,
  files,
  project,
  anim,
  onHelp,
}: {
  store: EditorStore;
  files: string[];
  project?: ProjectActions;
  anim?: AnimEdit;
  onHelp?(page: string): void;
}) {
  const scripts = files.filter(isScriptFile);
  const { selected } = useEditorState(store);
  const animState = useSyncExternalStore((anim ?? noAnim).subscribe, (anim ?? noAnim).getState);
  const keying = animState?.player && animState.anim && animState.player.animations[animState.anim] ? animState : null;
  if (!selected) {
    return (
      <section className="panel inspector">
        <div className="panel-title">Inspector</div>
        <div className="panel-body hint">Select a node to edit it.</div>
      </section>
    );
  }
  const node: Node = selected;
  const defs = propsOf(node);
  return (
    <section className="panel inspector">
      <div className="panel-title">Inspector</div>
      <div className="panel-body">
        <div className="type-name">
          {node.typeName}
          {onHelp && (
            <button className="help-q" title={`What is a ${node.typeName}? (opens Help)`} onClick={() => onHelp(`ref-${node.typeName}`)}>
              ?
            </button>
          )}
        </div>
        {node.owner && (
          <div className="hint">
            Part of <b>{node.owner.instance}</b>. Double-click 🔗 on “{node.owner.name}” to edit the original.
          </div>
        )}
        {node.instance && <div className="hint">🔗 Copy of {node.instance}</div>}
        <fieldset disabled={!!node.owner}>
        <div className="prop">
          <span>Name</span>
          <input key={node.getPath()} defaultValue={node.name} onBlur={(e) => store.rename(node, e.target.value)} />
        </div>
        {defs.map((def) => (
          <div className={"prop" + (keying ? " keyable" : "")} key={def.name}>
            <span>{labelOf(def.name)}</span>
            <PropEditor
              node={node}
              def={def}
              files={files}
              value={store.getProp(node, def.name)}
              onChange={(v) => store.setProp(node, def.name, v)}
            />
            {keying && KEYABLE.has(def.kind) && !(node instanceof AnimationPlayer) && (
              <button
                className="key-btn"
                title={`Add a key for ${labelOf(def.name)} at ${keying.time.toFixed(2)}s in “${keying.anim}”`}
                onClick={() => {
                  const player = keying.player!;
                  const v = structuredClone(getPropValue(node, def));
                  store.setProp(player, "animations", insertKey(player.animations, keying.anim, trackPath(player, node), def.name, keying.time, v));
                }}
              >
                🔑
              </button>
            )}
          </div>
        ))}
        <div className="prop">
          <span>Script</span>
          <div className="script-row">
            <select value={node.script ?? ""} onChange={(e) => store.setScript(node, e.target.value)}>
              <option value="">(none)</option>
              {node.script && !scripts.includes(node.script) && <option>{node.script}</option>}
              {scripts.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
            {node.script ? (
              <button title="Open this script" onClick={() => project?.openScript(node.script!)}>
                Edit
              </button>
            ) : (
              <>
                <button
                  title="Create a new Silk script for this node (Spinneret's own easy language)"
                  disabled={!project}
                  onClick={() => project?.createScriptFor(node, "silk").catch((e) => alert(String(e)))}
                >
                  New
                </button>
                <button
                  className="small"
                  title="Create a new TypeScript script instead"
                  disabled={!project}
                  onClick={() => project?.createScriptFor(node, "ts").catch((e) => alert(String(e)))}
                >
                  TS
                </button>
              </>
            )}
          </div>
        </div>
        </fieldset>
      </div>
    </section>
  );
}
