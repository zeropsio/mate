/**
 * What a frame's runtime does with the pictures a page names. The runtime is sent as its own source
 * text, and these go with it (`FRAME_RUNTIME`): each must reference nothing outside itself.
 */

/**
 * What a page to come waits on before it is drawn: the pictures it names that the frame neither
 * holds nor waited for before, each loaded once and at most until `bound`. Null when it brings
 * none: it is drawn at once. A picture that does not come never holds back what somebody draws:
 * past the bound the page is drawn and the picture follows, and the next page waits for it no more.
 */
export function picturesFirst(
  coming: Iterable<string>,
  held: (address: string) => boolean,
  tried: Set<string>,
  load: (address: string) => Promise<unknown>,
  bound: () => Promise<unknown>,
): Promise<unknown> | null {
  const fresh = [...coming].filter((address) => !held(address) && !tried.has(address));
  if (fresh.length === 0) return null;
  for (const address of fresh) tried.add(address);
  return Promise.race([Promise.allSettled(fresh.map(load)), bound()]);
}

/**
 * An element's classes as the eye tells it apart: a ground picture's address left out, so one
 * given a new address (written anew, or renewed) is the same thing held under the hand.
 */
export const classLook = (classes: string): string => classes.replace(/url\([^)]*\)/gu, "url()");
