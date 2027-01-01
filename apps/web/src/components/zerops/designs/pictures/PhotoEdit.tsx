/**
 * Edit photo: a picture of the design opened in the photo editor, which stands over the canvas
 * until Done. Its code comes only then (`photoEditorLazy`). While it is open the person's seat
 * says so (`here.photo`), so a colleague's press on the same photo waits with their name; Done
 * puts the photo's files in the design and points the page's picture, and the same one on the
 * page's other sizes, at its new flat picture, one step on the canvas.
 */
import { applyEdit } from "@t3tools/shared/design/edit";
import { desktopOf, THEME_FILE } from "@t3tools/shared/design/format";
import type { NodeId } from "@t3tools/shared/design/model";
import { use, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

import type { DesignSession, DesignSessionStore } from "../designSession";
import { useDesignSessionStore } from "../designSession";
import { elementOfId, idOfElement } from "../elementIds";
import { RoomPeopleContext } from "../people/RoomMarks";
import { NO_PHOTO_DRAWING, photoDraws } from "../photo/photoDraws";
import { OpenPhotoEditor } from "../photo/photoEditorLazy";
import { photoPlaceOf, type PhotoPlace } from "../photo/photoFile.logic";
import type { PhotoInDesign } from "../photo/photoInDesign";
import { sessionPages } from "../sessionPages";
import { openedPhoto, setOpenedPhoto, watchPhotoEditing, type OpenedPhoto } from "./photoOpened";
import { layOverApp } from "./photoOver";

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

/**
 * The pictures on the other sizes of the page `screen` (its desktop page, its phone page) that
 * show the same file: one photo drawn twice, so Done changes them with the one it was opened on.
 * A size given a picture of its own keeps it, and so does every other page.
 */
export function photoOnOtherSizes(
  page: Pick<DesignSession, "tree" | "screens">,
  screen: string,
  src: string,
): ReadonlyArray<{ readonly screen: string; readonly nodes: ReadonlyArray<NodeId> }> {
  const pages = sessionPages(page);
  const home = (each: string) => desktopOf(each, pages) ?? each;
  return page.screens.flatMap((other) => {
    if (other === screen || home(other) !== home(screen)) return [];
    const nodes = [...(page.tree(other)?.nodes.values() ?? [])].flatMap(({ id, tag }) =>
      tag === "img" && srcOf(page, other, id) === src ? [id] : [],
    );
    return nodes.length === 0 ? [] : [{ screen: other, nodes }];
  });
}

/**
 * The photo the editor opens on the element `node`: a picture saved in this design, as a photo of
 * its own or one already made; null for any other element or picture.
 */
export function photoOf(
  session: Pick<DesignSession, "tree" | "assetUrl">,
  screen: string,
  node: NodeId,
): { readonly src: string; readonly place: PhotoPlace } | null {
  if (session.tree(screen)?.nodes.get(node)?.tag !== "img") return null;
  const src = srcOf(session, screen, node);
  const place = src === "" || session.assetUrl(src) === null ? null : photoPlaceOf(src);
  return place === null ? null : { src, place };
}

/** Opens the editor over the photo `node` (`photoOf`), or says why this browser cannot. */
export function openPhotoEdit(store: DesignSessionStore, screen: string, node: NodeId) {
  const session = store.getState();
  const photo = photoOf(session, screen, node);
  if (photo === null) return;
  if (!photoDraws()) {
    session.say(NO_PHOTO_DRAWING);
    return;
  }
  const id = idOfElement(session, screen, node);
  if (id === null) {
    session.say("The page is being written: try again in a moment.");
    return;
  }
  setOpenedPhoto({ store, screen, element: id, src: photo.src, place: photo.place });
}

export function PhotoEdit() {
  const store = useDesignSessionStore();
  const state = useSyncExternalStore(watchPhotoEditing, openedPhoto);
  const people = use(RoomPeopleContext);
  const mine = state !== null && state.store === store ? state : null;
  // One hand at a time: a colleague who has this photo open is said by name, and it waits.
  const holder = mine
    ? (people.find((person) => person.here.photo === mine.place.folder) ?? null)
    : null;
  useEffect(() => {
    if (!holder) return;
    store.getState().say(`${holder.short} edits this photo now.`);
    setOpenedPhoto(null);
  }, [holder, store]);
  if (mine === null || holder) return null;
  return <PhotoOver key={`${mine.screen}:${mine.element}`} opened={mine} />;
}

function PhotoOver({ opened: o }: { readonly opened: OpenedPhoto }) {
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
        const shows = (nodes: ReadonlyArray<NodeId>) =>
          ({ kind: "attribute", nodes, name: "src", value: flat }) as const;
        const theme = session.files.get(THEME_FILE)?.text ?? null;
        session.changeDesign({
          screen: { file: o.screen, edits: [shows([node])] },
          files: photoOnOtherSizes(session, o.screen, o.src).map((other) => ({
            file: other.screen,
            apply: (text) =>
              text === null ? undefined : applyEdit(text, shows(other.nodes), theme)?.text,
            refused: "The page was changed meanwhile, so its photo stayed as it was.",
          })),
        });
        return true;
      },
      leave: () => setOpenedPhoto(null),
    }),
    [o],
  );
  const root = useRef<HTMLDivElement>(null);
  const { store } = o;
  useEffect(() => (root.current ? layOverApp(root.current, store) : undefined), [store]);
  return createPortal(
    <div className="fixed inset-0 z-50 outline-none" ref={root} tabIndex={-1}>
      <OpenPhotoEditor photo={photo} />
    </div>,
    document.body,
  );
}
