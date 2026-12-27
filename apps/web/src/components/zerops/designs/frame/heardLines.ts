/**
 * The lines of words others type, as the frame keeps them: each line one element, its words the
 * last told, its element named in every page the canvas told it for. A page the frame shows takes
 * away the names of older pages, as the canvas tells each line again in the new page's names; until
 * a page told for shows (its fonts or pictures not in yet, the frame asleep), the page still shown
 * keeps the line on its own name of the element, with every letter told since. Sent as its own
 * source with the frame's runtime (`FRAME_RUNTIME`): it must reference nothing outside itself.
 */
export function heardLines() {
  const lines = new Map<string, { words: string; readonly nodes: Map<number, string> }>();
  /** The page the canvas names lines in: the last one it sent. */
  let told = 0;
  return {
    /** A page sent to the frame: lines told from now on are named in it. */
    sent: (page: number) => {
      told = page;
    },
    /** A line told, or taken away (`node` null) from every page. */
    hear: (line: string, node: string | null, words: string) => {
      if (node === null) {
        lines.delete(line);
        return;
      }
      const one = lines.get(line) ?? { words, nodes: new Map<number, string>() };
      one.words = words;
      one.nodes.set(told, node);
      lines.set(line, one);
    },
    /** The page shown now: names in older pages go, and a line named in none of the rest. */
    shown: (page: number) => {
      for (const [line, one] of lines) {
        for (const named of one.nodes.keys()) if (named < page) one.nodes.delete(named);
        if (one.nodes.size === 0) lines.delete(line);
      }
    },
    /** The lines to lay on the page shown (`page`), in its names. */
    on: (page: number): ReadonlyArray<{ readonly node: string; readonly words: string }> =>
      [...lines.values()].flatMap(({ words, nodes }) => {
        const node = nodes.get(page);
        return node === undefined ? [] : [{ node, words }];
      }),
  };
}
