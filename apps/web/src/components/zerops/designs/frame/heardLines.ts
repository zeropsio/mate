/**
 * The lines of words others type, as the frame keeps them: each named in the page the canvas told it
 * for. A page the frame shows takes away the lines named in an older one, as the canvas tells each
 * again in the new page's names; a line told for a page still coming (its fonts or pictures not in
 * yet) waits for it, never taken away by the page it was told for. Sent as its own source with the
 * frame's runtime (`FRAME_RUNTIME`): it must reference nothing outside itself.
 */
export function heardLines() {
  const lines = new Map<
    string,
    { readonly node: string; readonly words: string; readonly page: number }
  >();
  /** The page the canvas names lines in: the last one it sent. */
  let told = 0;
  return {
    /** A page sent to the frame: lines told from now on are named in it. */
    sent: (page: number) => {
      told = page;
    },
    /** A line told, or taken away (`node` null). */
    hear: (line: string, node: string | null, words: string) => {
      if (node === null) lines.delete(line);
      else lines.set(line, { node, words, page: told });
    },
    /** The page shown now: lines named in an older one go. */
    shown: (page: number) => {
      for (const [line, one] of lines) if (one.page < page) lines.delete(line);
    },
    /** The lines to lay on the page shown (`page`). */
    on: (page: number): ReadonlyArray<{ readonly node: string; readonly words: string }> =>
      [...lines.values()].flatMap(({ node, words, page: named }) =>
        named === page ? [{ node, words }] : [],
      ),
  };
}
