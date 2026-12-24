/**
 * How a played screen stands in the player: the device its width is drawn for and the height of
 * its frame, the same page on the other devices it is drawn for, and the screen a press leads to
 * on the device being played.
 */
import { desktopOf, deviceHeight } from "@t3tools/shared/design/format";

export type PlayedDevice = "phone" | "tablet" | "desktop";

/** A screen this narrow is a phone's; under a laptop's width, a tablet's. */
const PHONE_BELOW = 600;
const TABLET_BELOW = 1024;
/** A screen up to this much taller than its device is still shown whole. */
const WHOLE_WITHIN = 1.05;

/** A room this narrow is a phone's: its page is the screen itself, and a phone page plays first. */
const NARROW_ROOM = 600;
export const narrowRoom = (width: number) => width > 0 && width < NARROW_ROOM;

export const playedDevice = (width: number): PlayedDevice =>
  width < PHONE_BELOW ? "phone" : width < TABLET_BELOW ? "tablet" : "desktop";

/**
 * The frame a played screen stands in. A screen no taller than its device is shown whole; a longer
 * one, or one as tall as what it holds, scrolls inside its device: a phone's and a tablet's at
 * their own height, a desktop's as tall as the room (`height` null).
 */
export function playedFrame(head: { readonly width: number; readonly height: number | null }): {
  readonly device: PlayedDevice;
  readonly height: number | null;
} {
  const device = playedDevice(head.width);
  const fold = deviceHeight(head.width);
  if (head.height !== null && head.height <= fold * WHOLE_WITHIN) {
    return { device, height: head.height };
  }
  return { device, height: device === "desktop" ? null : fold };
}

const deviceByName = (file: string): PlayedDevice =>
  /-tablet\.html?$/iu.test(file) ? "tablet" : "phone";

/**
 * The same page on each device it is drawn for, the desktop's first: the screen itself, or the
 * one it is the phone or tablet page of, with that one's other pages. One alone has no others.
 */
export function playedSiblings(
  screen: string,
  screens: ReadonlyArray<string>,
): ReadonlyArray<{ readonly screen: string; readonly device: PlayedDevice }> {
  const all = new Set(screens);
  const desktop = desktopOf(screen, all) ?? screen;
  return [
    { screen: desktop, device: "desktop" },
    ...screens
      .filter((each) => desktopOf(each, all) === desktop)
      .map((each) => ({ screen: each, device: deviceByName(each) })),
  ];
}

/** `home-phone.html` → `-phone`, when it is a desktop screen's phone or tablet page. */
const deviceSuffix = (screen: string, all: ReadonlySet<string>): string | null => {
  const desktop = desktopOf(screen, all);
  if (desktop === null) return null;
  return screen.slice(desktop.replace(/\.html?$/iu, "").length).replace(/\.html?$/iu, "");
};

/**
 * The screen a press leads to on the device being played: from a phone page, a press that names
 * a desktop screen goes to that screen's phone page where it has one. A design drawn for two
 * devices is then played through on either, whichever screen its links name.
 */
export function onPlayedDevice(from: string, to: string, screens: ReadonlyArray<string>): string {
  const all = new Set(screens);
  const suffix = deviceSuffix(from, all);
  if (suffix === null || desktopOf(to, all) !== null) return to;
  const named = /^(.+)\.(html?)$/iu.exec(to);
  if (!named) return to;
  const same = `${named[1]}${suffix}.${named[2]}`;
  return all.has(same) ? same : to;
}
