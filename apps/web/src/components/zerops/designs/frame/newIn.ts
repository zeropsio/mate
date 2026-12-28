/**
 * Of the elements a change put into a page, those a person sees come new, for the walk to draw in.
 * An element of the page that stood before and was moved in is no new thing, nor one made again
 * as one the same change took away (its tag, its attributes but the canvas's own, its own words),
 * nor a holder made again that holds what stood (a box written anew with one more child): only
 * what each holds that is new comes in. `remade`: of what went, what came again so. Sent as its own
 * source with the frame's runtime (`FRAME_RUNTIME`): it must reference nothing outside itself.
 */
export function newIn(
  added: ReadonlyArray<Element>,
  gone: ReadonlyArray<Element>,
  /** It stood on the page before the change: an element moved, never made. */
  stood: (element: Element) => boolean,
): { readonly fresh: ReadonlyArray<Element>; readonly remade: ReadonlySet<Element> } {
  const lookOf = (element: Element) => {
    const attributes = Array.from(element.attributes)
      .filter(
        ({ name }) =>
          name !== "data-node" && name !== "data-node-id" && !name.startsWith("data-mate-"),
      )
      .map(({ name, value }) => `${name}=${value}`)
      .sort();
    const words = Array.from(element.childNodes)
      .filter((child) => child.nodeType === 3)
      .map((child) => (child.nodeValue ?? "").trim())
      .filter((one) => one !== "")
      .join(" ");
    return `${element.tagName}|${attributes.join("|")}|${words}`;
  };
  /** The looks of what went, each as often as it went, with the element that went whole. */
  const looks = new Map<string, Array<Element | null>>();
  for (const root of gone)
    for (const one of [root, ...Array.from(root.querySelectorAll("*"))]) {
      const look = lookOf(one);
      looks.set(look, [...(looks.get(look) ?? []), one === root ? root : null]);
    }
  const remade = new Set<Element>();
  const take = (element: Element) => {
    const left = looks.get(lookOf(element));
    if (left === undefined || left.length === 0) return false;
    const went = left.shift();
    if (went !== null && went !== undefined) remade.add(went);
    return true;
  };
  const standsAgain = (element: Element) =>
    stood(element) || (looks.get(lookOf(element))?.length ?? 0) > 0;
  const fresh: Element[] = [];
  const visit = (element: Element) => {
    const holds = Array.from(element.children);
    if (stood(element) || take(element) || holds.some(standsAgain)) {
      for (const child of holds) visit(child);
      return;
    }
    fresh.push(element);
  };
  for (const element of added) visit(element);
  return { fresh, remade };
}
