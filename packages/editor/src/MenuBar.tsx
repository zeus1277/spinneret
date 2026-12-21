import { useEffect, useRef, useState } from "react";
import type { Menu } from "./menus";

/** File, Edit, Scene… at the top of the editor. Click a menu to open it; move along to the next while open. */
export function MenuBar({ menus }: { menus: Menu[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as globalThis.Node) && setOpen(null);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <div className="menubar" ref={ref}>
      {menus.map((m) => (
        <div key={m.label} className="menu">
          <button
            className={"menu-title" + (open === m.label ? " open" : "")}
            onMouseDown={() => setOpen(open === m.label ? null : m.label)}
            onMouseEnter={() => open && setOpen(m.label)}
          >
            {m.label}
          </button>
          {open === m.label && (
            <div className="menu-list" role="menu">
              {m.items.map((it, i) =>
                it === "-" ? (
                  <div key={i} className="menu-sep" />
                ) : (
                  <button
                    key={i}
                    role="menuitem"
                    className="menu-item"
                    disabled={it.disabled}
                    onClick={() => {
                      setOpen(null);
                      it.run();
                    }}
                  >
                    <span className="menu-check">{it.checked ? "✓" : ""}</span>
                    <span className="menu-label">{it.label}</span>
                    {it.shortcut && <span className="menu-key">{it.shortcut}</span>}
                  </button>
                ),
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
