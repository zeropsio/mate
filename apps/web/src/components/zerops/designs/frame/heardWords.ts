/**
 * Words others type, laid over the page's own until the page holds them: one line an element, every
 * typist's change already laid in it by the canvas (`heardLine`). Its own words are kept once, so
 * taking the line away gives the page's back. Sent as its own source with the frame's runtime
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
