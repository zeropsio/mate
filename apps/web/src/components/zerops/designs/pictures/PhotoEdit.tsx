/**
 * Edit photo: a picture of the design opened in the photo editor, which stands over the canvas
 * until Done. Its code comes only then (`photoEditorLazy`). While it is open the person's seat
 * says so (`here.photo`), so a colleague's press on the same photo waits with their name; Done
 * puts the photo's files in the design and points the page's picture at its new flat picture, one
 * step on the canvas (photo/INTO-A-DESIGN.md in the plans).
 */
import type { NodeId } from "@t3tools/shared/design/model";
import { use, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

import type { DesignSession, DesignSessionStore } from "../designSession";
import { useDesignSessionStore } from "../designSession";
import { elementOfId, idOfElement } from "../elementIds";
import { RoomPeopleContext } from "../people/RoomMarks";
import { NO_PHOTO_DRAWING, photoDraws } from "../photo/photoDraws";
import { OpenPhotoEditor } from "../photo/photoEditorLazy";
import { photoPlaceOf, type PhotoPlace } from "../photo/photoFolder.logic";
import type { PhotoInDesign } from "../photo/photoInDesign";

interface Opened {
  readonly store: DesignSessionStore;
  readonly screen: string;
  /** The picture's lasting id: a colleague's change of the page meanwhile renames its node. */
  readonly element: string;
  /** The picture's file as the page names it when it was opened. */
  readonly src: string;
  readonly place: PhotoPlace;
}

let opened: Opened | null = null;
const listeners = new Set<() => void>();
const watch = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const setOpened = (next: Opened | null) => {
  opened = next;
  for (const listener of listeners) listener();
};

/** The folder of the photo this tab has open, for the room; null: none. */
export const photoEditing = (store: DesignSessionStore) =>
  opened?.store === store ? opened.place.folder : null;
export const watchPhotoEditing = watch;

type Page = Pick<DesignSession, "tree" | "files">;

const srcOf = (state: Pick<DesignSession, "tree">, screen: string, node: NodeId) =>
  (state.tree(screen)?.nodes.get(node)?.attributes.get("src")?.trim() ?? "").replace(/^\.\//u, "");

/**
 * The picture Done points at, on the page as it stands now: the one of the lasting id it was
 * opened on, still showing the file it was opened with (`anyway`: whatever it shows); null where
 * it is gone or shows another.
 */
export function photoPictureIn(
  page: Page,
  screen: string,
  element: string,
  src: string,
  anyway: boolean,
): NodeId | null {
  const node = elementOfId(page, screen, element);
  if (node === null || page.tree(screen)?.nodes.get(node)?.tag !== "img") return null;
  return anyway || srcOf(page, screen, node) === src ? node : null;
}

/** Opens the editor over the picture element `node`, or says why this one cannot be. */
export function openPhotoEdit(store: DesignSessionStore, screen: string, node: NodeId) {
  const session = store.getState();
  const element = session.tree(screen)?.nodes.get(node);
  if (!element || element.tag !== "img") {
    session.say("Select one picture.");
    return;
  }
  if (!photoDraws()) {
    session.say(NO_PHOTO_DRAWING);
    return;
  }
  const src = srcOf(session, screen, node);
  const place = src === "" || session.assetUrl(src) === null ? null : photoPlaceOf(src);
  if (place === null) {
    session.say("Only a picture saved in this design can be edited as a photo.");
    return;
  }
  const id = idOfElement(session, screen, node);
  if (id === null) {
    session.say("The page is being written: try again in a moment.");
    return;
  }
  setOpened({ store, screen, element: id, src, place });
}

export function PhotoEdit() {
  const store = useDesignSessionStore();
  const state = useSyncExternalStore(watch, () => opened);
  const people = use(RoomPeopleContext);
  const mine = state !== null && state.store === store ? state : null;
  // One hand at a time: a colleague who has this photo open is said by name, and it waits.
  const holder = mine
    ? (people.find((person) => person.here.photo === mine.place.folder) ?? null)
    : null;
  useEffect(() => {
    if (!holder) return;
    store.getState().say(`${holder.short} edits this photo now.`);
    setOpened(null);
  }, [holder, store]);
  if (mine === null || holder) return null;
  return <PhotoOver key={`${mine.screen}:${mine.element}`} opened={mine} />;
}

function PhotoOver({ opened: o }: { readonly opened: Opened }) {
  const photo = useMemo<PhotoInDesign>(
    () => ({
      key: { design: o.store.getState().path, folder: o.place.folder, from: o.place.state },
      src: o.src,
      url: (file) => o.store.getState().assetUrl(file),
      files: () => {
        const { assets, assetsComing } = o.store.getState();
        return [...assets.keys(), ...assetsComing];
      },
      put: (file, bytes) => o.store.getState().putPhotoFile(file, bytes),
      point: (flat, anyway) => {
        const session = o.store.getState();
        const node = photoPictureIn(session, o.screen, o.element, o.src, anyway);
        if (node === null) return false;
        session.edit(o.screen, [{ kind: "attribute", nodes: [node], name: "src", value: flat }]);
        return true;
      },
      leave: () => setOpened(null),
    }),
    [o],
  );
  // Over the canvas, outside its room: no key or press of the editor's is the canvas's. The
  // focus stays in it (a press anywhere in it lands on it), so the canvas never takes keys from
  // the focus being nowhere.
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => root.current?.focus({ preventScroll: true }), []);
  return createPortal(
    <div className="fixed inset-0 z-50 outline-none" ref={root} tabIndex={-1}>
      <OpenPhotoEditor photo={photo} />
    </div>,
    document.body,
  );
}
