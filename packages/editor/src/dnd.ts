/** Drag-and-drop of project files between panels. */
export const PROJECT_PATH_MIME = "application/x-engine-path";

export function setDraggedPath(e: React.DragEvent, path: string) {
  e.dataTransfer.setData(PROJECT_PATH_MIME, path);
  e.dataTransfer.setData("text/plain", path);
  e.dataTransfer.effectAllowed = "copy";
}

export function getDraggedPath(e: React.DragEvent | DragEvent): string | null {
  return e.dataTransfer?.getData(PROJECT_PATH_MIME) || null;
}

export function isDraggingPath(e: React.DragEvent | DragEvent): boolean {
  return !!e.dataTransfer?.types.includes(PROJECT_PATH_MIME);
}
