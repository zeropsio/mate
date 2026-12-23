import {
  createContext,
  startTransition,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";

import { idleAfterFirstScreen } from "~/lib/firstScreen";
import { watchNear } from "~/lib/nearRows";

import { Button } from "../ui/button";

/** The list is covered and the first screen not yet drawn: its rows wait (`useCoveredRowsWait`). */
export const RowsWait = createContext(false);

/** Whether a covered list still leaves its rows unbuilt: until the first screen stands, then idle. */
export function useCoveredRowsWait(): boolean {
  const [waits, setWaits] = useState(true);
  useEffect(() => {
    idleAfterFirstScreen(() => startTransition(() => setWaits(false)));
  }, []);
  return waits;
}

type Marks = Readonly<Record<`data-${string}`, string>>;

/**
 * A row built once it stands near its list's view, and kept from then on. Until then its stand-in
 * holds its place at its true height — its name and one press — so the keys, the drag, the band and
 * a scroll to it find it; a press or the focus reaching that builds the row and goes on to the
 * row's own press.
 */
export function SeenRow({
  ahead,
  name,
  boxClassName,
  boxMarks,
  nameClassName,
  surface,
  pressMarks,
  expanded,
  children,
}: {
  /** Built wherever it stands: the open one, or one a reveal is about to land on. */
  readonly ahead: boolean;
  readonly name: string;
  readonly boxClassName?: string;
  readonly boxMarks?: Marks;
  /** The name in its place over the whole press, as tall as the built row. */
  readonly nameClassName: string;
  /** The built row's own press (`data-zerops-surface`), worn by the stand-in's too. */
  readonly surface: string;
  readonly pressMarks?: Marks;
  readonly expanded?: boolean | undefined;
  readonly children: ReactNode;
}) {
  const waits = useContext(RowsWait);
  const [seen, setSeen] = useState(() => ahead || typeof IntersectionObserver === "undefined");
  if (ahead && !seen) setSeen(true);
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (seen || waits || box.current === null) return;
    return watchNear(box.current, () => setSeen(true));
  }, [seen, waits]);
  if (seen) return children;
  const build = (): HTMLElement | null => {
    const list = box.current?.parentElement;
    if (box.current === null || list == null) return null;
    const at = Array.from(list.children).indexOf(box.current);
    flushSync(() => setSeen(true));
    return (
      list.children[at]?.querySelector<HTMLElement>(`[data-zerops-surface="${surface}"]`) ?? null
    );
  };
  return (
    <div className={boxClassName} ref={box} {...boxMarks}>
      <Button
        aria-expanded={expanded}
        className="block w-full"
        data-zerops-surface={surface}
        onClick={() => build()?.click()}
        onFocus={(event) => {
          // A pointer's own press focuses it too: built under that pointer, its click would be lost.
          if (!event.currentTarget.matches(":focus-visible")) return;
          const press = build();
          press?.focus({ preventScroll: true });
          press?.scrollIntoView({ block: "nearest" });
        }}
        variant="bare"
        {...pressMarks}
      >
        <span className={nameClassName}>{name}</span>
      </Button>
    </div>
  );
}
