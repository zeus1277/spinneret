/** How the game fits the window. pixel = crisp whole-number scaling (pixel art); fit = smooth scaling; none = 1 game pixel per screen pixel. */
export type DisplaySettings = { width: number; height: number; stretch: "pixel" | "fit" | "none" };

export type DisplayLayout = {
  /** Size the game is drawn at. */
  canvasW: number;
  canvasH: number;
  /** Size it's shown at on screen, and where (letterboxed, centered). */
  cssW: number;
  cssH: number;
  offsetX: number;
  offsetY: number;
  /** How many game pixels the 2D view covers. */
  viewW: number;
  viewH: number;
};

export function computeDisplay(containerW: number, containerH: number, d?: DisplaySettings): DisplayLayout {
  if (!d || d.stretch === "none" || !d.width || !d.height) {
    return { canvasW: containerW, canvasH: containerH, cssW: containerW, cssH: containerH, offsetX: 0, offsetY: 0, viewW: containerW, viewH: containerH };
  }
  const fit = Math.min(containerW / d.width, containerH / d.height);
  const scale = d.stretch === "pixel" && fit >= 1 ? Math.floor(fit) : fit;
  const cssW = d.width * scale;
  const cssH = d.height * scale;
  const pixel = d.stretch === "pixel";
  return {
    canvasW: pixel ? d.width : Math.max(1, Math.round(cssW)),
    canvasH: pixel ? d.height : Math.max(1, Math.round(cssH)),
    cssW,
    cssH,
    offsetX: (containerW - cssW) / 2,
    offsetY: (containerH - cssH) / 2,
    viewW: d.width,
    viewH: d.height,
  };
}
