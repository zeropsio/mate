/**
 * How a played screen stands in the player: the device its width is drawn for and the height of
 * its frame, the same page on the other devices it is drawn for, and the screen a press leads to
 * on the device being played.
 */
import {
  desktopOf,
  deviceHeight,
  deviceOfPage,
  deviceOfWidth,
  type DesignPages,
  type PageDevice,
} from "@t3tools/shared/design/format";

export type PlayedDevice = PageDevice;

/** A screen up to this much taller than its device is still shown whole. */
const WHOLE_WITHIN = 1.05;

/** A room this narrow is a phone's: its page is the screen itself, and a phone page plays first. */
const NARROW_ROOM = 600;
export const narrowRoom = (width: number) => width > 0 && width < NARROW_ROOM;

/**
 * The frame a played screen stands in. A screen no taller than its device is shown whole; a longer
 * one, or one as tall as what it holds, scrolls inside its device: a phone's and a tablet's at
 * their own height, a desktop's as tall as the room (`height` null).
 */
export function playedFrame(head: { readonly width: number; readonly height: number | null }): {
  readonly device: PlayedDevice;
  readonly height: number | null;
} {
  const device = deviceOfWidth(head.width);
  const fold = deviceHeight(head.width);
  if (head.height !== null && head.height <= fold * WHOLE_WITHIN) {
    return { device, height: head.height };
  }
  return { device, height: device === "desktop" ? null : fold };
}

/**
 * The same page on each device it is drawn for, the desktop's first: the screen itself, or the
 * one it is the phone or tablet page of, with that one's other pages. One alone has no others.
 */
export function playedSiblings(
  screen: string,
  screens: ReadonlyArray<string>,
  pages: DesignPages,
): ReadonlyArray<{ readonly screen: string; readonly device: PlayedDevice }> {
  const desktop = desktopOf(screen, pages) ?? screen;
  return [
    { screen: desktop, device: "desktop" },
    ...screens
      .filter((each) => desktopOf(each, pages) === desktop)
      .map((each) => ({ screen: each, device: deviceOfPage(each, pages) })),
  ];
}

/**
 * The screen a press leads to on the device being played: from a phone page, a press that names
 * a desktop screen goes to that screen's phone page where it has one. A design drawn for two
 * devices is then played through on either, whichever screen its links name.
 */
export function onPlayedDevice(
  from: string,
  to: string,
  screens: ReadonlyArray<string>,
  pages: DesignPages,
): string {
  if (desktopOf(from, pages) === null || desktopOf(to, pages) !== null) return to;
  const device = deviceOfPage(from, pages);
  return (
    playedSiblings(to, screens, pages).find((each) => each.device === device && each.screen !== to)
      ?.screen ?? to
  );
}
