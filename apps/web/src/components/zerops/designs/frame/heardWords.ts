/**
 * Words other people type, laid over the page's own until the page holds them. Several may type in
 * one element at once: its own words are kept once, for all of them, so taking the typed words away
 * gives the page's back whoever came first. Sent as its own source with the frame's runtime
 * (`FRAME_RUNTIME`): it must reference nothing outside itself.
 */
export function heardWords(put: (element: Element, words: string) => void) {
  const own = new Map<Element, ReadonlyArray<Node>>();
  return {
    lay: (element: Element, words: string) => {
      if (!own.has(element))
        own.set(
          element,
          Array.from(element.childNodes, (child) => child.cloneNode(true)),
        );
      put(element, words);
    },
    clear: () => {
      for (const [element, words] of own) element.replaceChildren(...words);
      own.clear();
    },
    over: (element: Element) => own.has(element),
  };
}
