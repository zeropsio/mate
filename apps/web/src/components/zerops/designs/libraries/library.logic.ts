/**
 * A design's library: which designs of the project it may use, how its library stands, and which
 * component of the selection comes from it. Every answer is read from the session and the list.
 */
import { screenWords } from "@t3tools/client-runtime/zerops/designLooks";
import {
  designFileKind,
  MANIFEST_FILE,
  neighbourPath,
  readManifest,
} from "@t3tools/shared/design/format";
import { partFileOf, partNameOf } from "@t3tools/shared/design/parts";

import type { DesignSession } from "../designSession";

/** A design of the project another may use as its library. */
export interface LibraryChoice {
  /** Its folder's name, as design.json names it: `brand`. */
  readonly folder: string;
  readonly name: string;
}

/** The last folder of a design's path: what design.json calls it by. */
export const folderOf = (path: string) => path.replace(/\/+$/u, "").split("/").at(-1) ?? path;

/**
 * The designs `path` may use: the project's own ones beside it that offer themselves as a library,
 * itself left out, by name. One found outside the project is none: moving it in can rename it.
 */
export function libraryChoices(
  designs: ReadonlyArray<{
    readonly path: string;
    readonly name: string;
    readonly isLibrary?: true;
    readonly movable?: true;
  }>,
  path: string,
): ReadonlyArray<LibraryChoice> {
  return designs
    .filter(
      (design) =>
        design.isLibrary === true &&
        design.movable !== true &&
        design.path !== path &&
        neighbourPath(path, folderOf(design.path)) === design.path,
    )
    .map((design) => ({ folder: folderOf(design.path), name: design.name }))
    .toSorted((a, b) => a.name.localeCompare(b.name));
}

/** How the library a design names stands now. */
export type LibraryStanding =
  | { readonly kind: "none" }
  | { readonly kind: "reading"; readonly name: string }
  | { readonly kind: "here"; readonly name: string; readonly components: number }
  /** Named, but its folder is gone or cannot be read: its components stand as placeholders. */
  | { readonly kind: "gone"; readonly name: string };

export function libraryStanding(session: DesignSession): LibraryStanding {
  const library = session.library;
  if (session.manifest.library === null || library === null) return { kind: "none" };
  // Its design.json's name; gone, nothing is left to read it from, so its folder as words.
  const name =
    readManifest(library.files.get(MANIFEST_FILE)?.text ?? null).name ??
    screenWords(session.manifest.library);
  if (library.state === "gone" || library.state === "refused") return { kind: "gone", name };
  if (library.files.size === 0) return { kind: "reading", name };
  const components = [...library.files.keys()].filter((file) => designFileKind(file) === "part");
  return { kind: "here", name, components: components.length };
}

/** The component file of the one instance selected when it is drawn from the library; else null. */
export function libraryPartSelected(session: DesignSession): string | null {
  const { selection } = session;
  if (selection.kind !== "nodes" || selection.nodes.length !== 1) return null;
  const tag = session.tree(selection.screen)?.nodes.get(selection.nodes[0]!)?.tag;
  const name = tag === undefined ? null : partNameOf(tag);
  if (name === null) return null;
  const file = partFileOf(name);
  return !session.files.has(file) && session.library?.files.has(file) === true ? file : null;
}
