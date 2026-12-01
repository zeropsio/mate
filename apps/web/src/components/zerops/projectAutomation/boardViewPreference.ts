/**
 * The Board's view this browser chose last, List or Flow: a preference, for this account, kept so
 * the next visit opens where the person left it. A browser that keeps nothing opens List.
 */
import * as Schema from "effect/Schema";

import { getLocalStorageItem, setLocalStorageItem } from "../../../hooks/useLocalStorage";

const STORAGE_KEY = "mate:board-view:v1";
const BoardViewSchema = Schema.Literals(["list", "flow"]);
export type BoardViewPreference = typeof BoardViewSchema.Type;

export function readBoardView(): BoardViewPreference | null {
  try {
    return getLocalStorageItem(STORAGE_KEY, BoardViewSchema);
  } catch (error) {
    console.error("Could not read the Board's view.", error);
    return null;
  }
}

export function saveBoardView(view: BoardViewPreference): void {
  try {
    setLocalStorageItem(STORAGE_KEY, view, BoardViewSchema);
  } catch (error) {
    console.error("Could not save the Board's view.", error);
  }
}
