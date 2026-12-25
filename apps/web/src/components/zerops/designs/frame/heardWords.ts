/**
 * Words others type, laid over the page's own until the page holds them: one line an element, every
 * typist's change already laid in it by the canvas (`heardLine`). Its own words are kept once, so
 * taking the line away gives the page's back. Sent as its own source with the frame's runtime
 * (`FRAME_RUNTIME`): it must reference nothing outside itself.
 */
export function heardWords(
  put: (element: Element, words: string) => void,
  /** Ends what is still being written into the page's words: a walk typing somebody's change in. */
  settle: () => void,
) {
  const own = new Map<Element, ReadonlyArray<Node>>();
  /**
   * An element's own words kept as they stand once settled: the page's whole. Kept half typed, they
   * came back without the word still being typed in, and a field opened on them deleted it.
   */
  const settled = (element: Element) => {
    settle();
    own.set(
      element,
      Array.from(element.childNodes, (child) => child.cloneNode(true)),
    );
  };
  return {
    lay: (element: Element, words: string) => {
      if (!own.has(element)) settled(element);
      put(element, words);
    },
    clear: () => {
      for (const [element, words] of own) element.replaceChildren(...words);
      own.clear();
    },
    over: (element: Element) => own.has(element),
  };
}
