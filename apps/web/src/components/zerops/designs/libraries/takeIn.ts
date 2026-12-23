/**
 * Take this component in as its own: the library's file becomes the design's under the same name,
 * so its instances stay as they are and the design's own wins from then on. A component naming
 * pictures of the library's assets/ is not taken in: nothing copies a picture between designs yet.
 */
import type { DesignSession, DesignSessionStore } from "../designSession";
import { libraryPartSelected } from "./library.logic";

/** The selected library component's text when it can be taken in; null when it cannot. */
export function takeableText(session: DesignSession): string | null {
  const file = libraryPartSelected(session);
  const library = session.library;
  const text = file === null ? undefined : library?.files.get(file)?.text;
  if (text === undefined || library === null) return null;
  return [...library.assets.keys()].some((picture) => text.includes(picture)) ? null : text;
}

export function takeInComponent(store: DesignSessionStore) {
  const session = store.getState();
  const file = libraryPartSelected(session);
  const text = takeableText(session);
  if (file !== null && text !== null) session.createFile(file, text);
}
