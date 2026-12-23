/**
 * Take a library's component in as its own: its file and the pictures it names from the library's
 * assets/ are copied into the design by the Mate's server. The component keeps its name, so its
 * instances stay as they are and the design's own wins from then on; a picture whose name the
 * design holds already comes in under the next free one, and the component names it so.
 */
import { partWords } from "@t3tools/shared/design/parts";
import { failureWords } from "@t3tools/shared/failureWords";

import type { DesignSession, DesignSessionStore } from "../designSession";
import { libraryPartSelected } from "./library.logic";

/**
 * What taking `file` in copies: the library's component and the library's pictures it names; null
 * when the library has no such component, or the design has one of its own by that name.
 */
export function takeablePart(
  session: DesignSession,
  file: string | null,
): { readonly file: string; readonly files: ReadonlyArray<string> } | null {
  const library = session.library;
  const text = file === null ? undefined : library?.files.get(file)?.text;
  if (file === null || library === null || text === undefined || session.files.has(file))
    return null;
  const pictures = [...library.assets.keys()].filter((picture) => text.includes(picture));
  return { file, files: [file, ...pictures] };
}

/** The component of the one selected instance, when it can be taken in. */
export const takeable = (session: DesignSession) =>
  takeablePart(session, libraryPartSelected(session));

export async function takeInPart(store: DesignSessionStore, file: string) {
  const session = store.getState();
  const taken = takeablePart(session, file);
  const library = session.library;
  if (taken === null || library === null) return;
  const name = partWords(file.slice(file.lastIndexOf("/") + 1).replace(/\.html$/u, ""));
  try {
    await session.copyFrom(library.path, taken.files);
  } catch (error) {
    store
      .getState()
      .say(`${name} stays the library's: ${failureWords(error, "it could not be copied")}`);
  }
}

/** Take this component in as its own, for the one selected instance. */
export function takeInComponent(store: DesignSessionStore) {
  const file = libraryPartSelected(store.getState());
  if (file !== null) void takeInPart(store, file);
}
