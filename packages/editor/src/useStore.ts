import { useSyncExternalStore } from "react";
import type { EditorStore, EditorState } from "./state/editorStore";

export function useEditorState(store: EditorStore): EditorState {
  return useSyncExternalStore(store.subscribe, store.getState);
}
