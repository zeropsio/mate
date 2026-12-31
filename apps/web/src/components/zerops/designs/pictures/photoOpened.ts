/**
 * The photo this tab has open in the photo editor, apart from the editor's own component: the room
 * says it to the others (`here.photo`), the editor (`PhotoEdit`) opens and leaves it.
 */
import type { DesignSessionStore } from "../designSession";
import type { PhotoPlace } from "../photo/photoFile.logic";

export interface OpenedPhoto {
  readonly store: DesignSessionStore;
  readonly screen: string;
  /** The picture's lasting id: a colleague's change of the page meanwhile renames its node. */
  readonly element: string;
  /** The picture's file as the page names it when it was opened. */
  readonly src: string;
  readonly place: PhotoPlace;
}

let opened: OpenedPhoto | null = null;
const listeners = new Set<() => void>();
export const openedPhoto = () => opened;
export const setOpenedPhoto = (next: OpenedPhoto | null) => {
  opened = next;
  for (const listener of listeners) listener();
};
export const watchPhotoEditing = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** The folder of the photo this tab has open, for the room; null: none. */
export const photoEditing = (store: DesignSessionStore) =>
  opened?.store === store ? opened.place.folder : null;
