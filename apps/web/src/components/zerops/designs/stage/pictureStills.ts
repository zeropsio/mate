/**
 * The pictures of a design handed on as its pages' stills: its folder holds a true picture of
 * every page, taken as it was handed on, so nothing is made where it is opened (a visitor's phone
 * draws no page it does not show). A handed design never changes: its pictures stand for good.
 */
import type { PageStill, PageStills } from "./pageStills";

/** A picture of a design that never changes: always as new as any drawing of its page. */
const NEVER_OLDER = Number.MAX_SAFE_INTEGER;

/**
 * Stills from each screen's picture in the folder; `widthOf` is the width its page stands at;
 * `grounds` the colour each page stands on, as the folder says it. Each is read once, as the
 * stage first wants it.
 */
export function pictureStills(
  pictures: ReadonlyMap<string, string>,
  widthOf: (screen: string) => number | undefined,
  grounds: ReadonlyMap<string, string>,
): PageStills {
  const stills = new Map<string, PageStill>();
  const asked = new Set<string>();
  /** Pages whose picture did not load: their live frames show them. */
  const unread = new Set<string>();
  const told = new Set<(screen: string) => void>();
  const read = async (screen: string, address: string) => {
    const image = new Image();
    image.src = address;
    try {
      await image.decode();
    } catch {
      // A picture that does not load leaves its page to its ground until the page is live.
      unread.add(screen);
      for (const tell of told) tell(screen);
      return;
    }
    const bitmap = await createImageBitmap(image);
    const width = widthOf(screen) ?? image.naturalWidth;
    stills.set(screen, {
      screen,
      drawn: NEVER_OLDER,
      width: bitmap.width,
      bitmap,
      page: { width, height: (width * bitmap.height) / bitmap.width },
      // A picture decoded whole: nothing of it is still to come.
      settled: true,
    });
    for (const tell of told) tell(screen);
  };
  return {
    now: (screen) => stills.get(screen),
    // A handed design never changes: its picture, once read, is of the page as it is.
    isNow: (screen) => (stills.has(screen) ? true : unread.has(screen) ? false : null),
    want: (wants) => {
      for (const { screen } of wants) {
        const address = pictures.get(screen);
        if (address === undefined || asked.has(screen)) continue;
        asked.add(screen);
        void read(screen, address);
      }
    },
    subscribe: (tell) => {
      told.add(tell);
      return () => told.delete(tell);
    },
    // Taken when the design was handed on: no page of it fails to draw here.
    failed: () => false,
    ground: (screen) => grounds.get(screen) ?? null,
  };
}
