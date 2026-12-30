/** A window keeps its count while another is in front. Losing focus to another app changes nothing. */
export function windowBadge<W>(write: (count: number) => void) {
  const counts = new Map<W, number>();
  let selected: W | undefined;
  const front = () => selected ?? counts.keys().next().value;
  return {
    forSettings(focused: W | null) {
      return focused !== null && counts.has(focused) ? focused : [...counts.keys()].at(-1);
    },
    open(window: W) {
      counts.set(window, 0);
    },
    focus(window: W) {
      const count = counts.get(window);
      if (count === undefined) return;
      selected = window;
      write(count);
    },
    report(window: W, count: number) {
      if (!counts.has(window)) return;
      counts.set(window, count);
      if (window === front()) write(count);
    },
    close(window: W) {
      const current = front();
      counts.delete(window);
      if (window !== current) return;
      selected = undefined;
      write(counts.values().next().value ?? 0);
    },
  };
}
