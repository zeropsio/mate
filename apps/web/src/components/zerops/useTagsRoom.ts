import { type RefObject, useLayoutEffect } from "react";

/** The gap between a project's places' tag and the time after it. */
const TAG_TIME_GAP_PX = 6;

/**
 * The room a project's places' tag takes at the end of its row's first line (`ROW_TAGS`): the
 * tag stands beside the row's own button, never inside it, just before the time (`data-menu-time`),
 * by the widths the two measure — before the first paint, and again whenever the tag comes, goes
 * or changes its words, the time its width, or the room the row's meta keeps for the tag
 * (`data-menu-tags-room`). The line under the name never moves for it (run 2: a busy stage's chip
 * at that line's start pushed the Mate's words aside, and back).
 *
 * The tag's word (`data-menu-tag-word`) folds where that room is narrower than the whole tag, so the
 * title gives way only once the tag is its dot alone. The word's own width is read through its
 * fold, so folding moves neither width the room is sized from.
 */
export function useTagsRoom(
  row: RefObject<HTMLElement | null>,
  tags: RefObject<HTMLElement | null>,
  present: boolean,
): void {
  useLayoutEffect(() => {
    const rowElement = row.current;
    const tagsElement = tags.current;
    if (rowElement === null) return;
    if (!present || tagsElement === null) {
      rowElement.removeAttribute("data-tags");
      rowElement.removeAttribute("data-tags-folded");
      rowElement.style.removeProperty("--menu-tags-w");
      rowElement.style.removeProperty("--menu-tags-fold-w");
      rowElement.style.removeProperty("--menu-time-w");
      return;
    }
    const box: HTMLElement = rowElement;
    const tag: HTMLElement = tagsElement;
    const observer = tagRoomObserver();
    // The time and the meta's room are its row's words' own: read anew, so one drawn again is
    // the one measured.
    const heard = new Map<string, HTMLElement>();
    const hear = (selector: string): HTMLElement | null => {
      const found = box.querySelector<HTMLElement>(selector);
      const before = heard.get(selector);
      if (found !== (before ?? null)) {
        if (before !== undefined) {
          observer?.unobserve(before);
          tagRooms.delete(before);
          heard.delete(selector);
        }
        if (found !== null) {
          heard.set(selector, found);
          tagRooms.set(found, room);
          observer?.observe(found);
        }
      }
      return found;
    };
    let placed = "";
    const room: TagRoom = {
      read() {
        const time = hear("[data-menu-time]");
        const kept = hear("[data-menu-tags-room]");
        const word = tag.querySelector<HTMLElement>("[data-menu-tag-word]");
        const folded = tag.offsetWidth - (word?.offsetWidth ?? 0);
        const whole = folded + (word?.scrollWidth ?? 0);
        const timeWidth =
          time === null || time.offsetWidth === 0 ? 0 : time.offsetWidth + TAG_TIME_GAP_PX;
        const fold = kept !== null && whole > 0 && kept.offsetWidth < whole;
        // Only a width that changed moves the tag: a reading that changed nothing writes nothing,
        // so the observer never answers its own write.
        const reading = `${String(whole)} ${String(folded)} ${String(timeWidth)} ${String(fold)}`;
        if (reading === placed) return null;
        placed = reading;
        return () => {
          box.toggleAttribute("data-tags", whole > 0);
          box.toggleAttribute("data-tags-folded", fold);
          box.style.setProperty("--menu-tags-w", `${String(whole)}px`);
          box.style.setProperty("--menu-tags-fold-w", `${String(folded)}px`);
          box.style.setProperty("--menu-time-w", `${String(timeWidth)}px`);
        };
      },
    };
    if (observer === null) {
      // Nothing to hear the layout from: measured here, as it was.
      room.read()?.();
      return;
    }
    tagRooms.set(tag, room);
    observer.observe(tag);
    return () => {
      observer.unobserve(tag);
      tagRooms.delete(tag);
      for (const element of heard.values()) {
        observer.unobserve(element);
        tagRooms.delete(element);
      }
    };
  }, [present, row, tags]);
}

/** One row's tag room: its widths read, and what to write for them, or nothing where none moved. */
interface TagRoom {
  readonly read: () => (() => void) | null;
}

const tagRooms = new Map<Element, TagRoom>();
let tagRoomsHeard: ResizeObserver | null = null;

/**
 * The one observer every row's tag and time are heard from. The browser calls it once it has laid
 * the page out and before it paints, with every row that changed: all their widths are read, then
 * all are written, so the menu's rows share one layout. Measured in each row's own layout effect,
 * every row forced a layout of its own for the widths the row before it had just written — 68 of
 * them in one load of the menu.
 */
function tagRoomObserver(): ResizeObserver | null {
  if (typeof ResizeObserver === "undefined") return null;
  tagRoomsHeard ??= new ResizeObserver((entries) => {
    const rooms = new Set<TagRoom>();
    for (const entry of entries) {
      const room = tagRooms.get(entry.target);
      if (room !== undefined) rooms.add(room);
    }
    const writes = [...rooms].map((room) => room.read());
    for (const write of writes) write?.();
  });
  return tagRoomsHeard;
}
