/** Little pictures for items in the hotbar and inventory screen. */
import { ItemModels, Items } from "@engine/runtime";

/** Make a colour lighter (k > 0) or darker (k < 0). */
export function shade(hex: string, k: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.round(k > 0 ? c + (255 - c) * k : c * (1 + k)));
  return "#" + ch.map((c) => Math.max(0, Math.min(255, c)).toString(16).padStart(2, "0")).join("");
}

/** A colour from an item's name, for items with no colour of their own. */
function colorFor(id: string): string {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `hsl(${h % 360} 45% 45%)`;
}

/**
 * The picture for an item, as HTML: a picture of its model if it has one (ItemModels, made in Loom); its `icon`
 * image; a small cube in its colour for blocks (`model: "block"`); otherwise its first letter on a coloured tile.
 */
export function iconHTML(id: string): string {
  const pic = ItemModels.icon(id, 64);
  if (pic) return `<img src="${pic}" alt="" draggable="false" style="width:100%;height:100%;object-fit:contain;image-rendering:pixelated">`;
  const d = Items.get(id);
  if (typeof d.icon === "string" && d.icon) return `<img src="${encodeURI(d.icon)}" alt="" draggable="false" style="width:100%;height:100%;object-fit:contain;image-rendering:pixelated">`;
  const color = typeof d.color === "string" ? d.color : "";
  if (d.model === "block" && color.startsWith("#")) {
    return `<svg viewBox="0 0 32 32" width="100%" height="100%">
      <polygon points="16,3 29,10 16,17 3,10" fill="${shade(color, 0.25)}"/>
      <polygon points="3,10 16,17 16,30 3,23" fill="${color}"/>
      <polygon points="29,10 16,17 16,30 29,23" fill="${shade(color, -0.3)}"/>
    </svg>`;
  }
  const letter = (d.name || id).trim().charAt(0).toUpperCase().replace(/[<>&"]/g, "");
  return `<div style="width:100%;height:100%;border-radius:4px;background:${color || colorFor(id)};display:flex;align-items:center;justify-content:center;font:bold 15px system-ui;color:#fff;text-shadow:0 1px 2px #0008">${letter}</div>`;
}
