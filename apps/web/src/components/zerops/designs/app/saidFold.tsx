/**
 * A page named in plain words and then by its file ("Home `…/home.html` leads with …") is one
 * chip, not the name and then a sign: the words that say the name pass into the chip. The paragraph
 * hands the words before a design's file to the file's chip (`foldSaid`), and the chip, which
 * alone knows the page's name, says how many of them it took (`claim`). Words that do not end on
 * the name stay as they are.
 */
import {
  Children,
  createContext,
  isValidElement,
  use,
  useMemo,
  useState,
  type ReactNode,
} from "react";

interface SaidFoldValue {
  /** The words before the file, as far back as a name reaches. */
  readonly before: string;
  /** How many of them stay in the sentence: the rest is the name, which the chip says. */
  readonly keep: (kept: number) => void;
}

const SaidFoldContext = createContext<SaidFoldValue | null>(null);

/** The words before this file in its sentence, where its paragraph handed them over. */
export const useSaidFold = (): SaidFoldValue | null => use(SaidFoldContext);

function SaidFold(props: { readonly before: string; readonly children: ReactNode }) {
  const { before } = props;
  const [kept, setKept] = useState({ before, count: before.length });
  // Words still arriving are new words: all of them stand until the chip has read them.
  const count = kept.before === before ? kept.count : before.length;
  const value = useMemo(
    () => ({ before, keep: (next: number) => setKept({ before, count: next }) }),
    [before],
  );
  return (
    <SaidFoldContext value={value}>
      {before.slice(0, count)}
      {props.children}
    </SaidFoldContext>
  );
}

/** A file of some design, as a link's address or a path in code names it. */
const DESIGN_FILE = /(?:^|\/)design\/[^/\s]+\/(?:parts\/)?[^/\s]+\.html?(?:[:#]\d+)?$/u;
/** No name is longer than this many of the words' letters: what stands further back is not handed over. */
const NAME_REACH = 48;

/** Whether a paragraph's child is a link or a path in code that names a design's file. */
function namesDesignFile(child: ReactNode): boolean {
  if (!isValidElement<{ href?: unknown; children?: unknown }>(child)) return false;
  const { href, children } = child.props;
  return (
    (typeof href === "string" && DESIGN_FILE.test(href)) ||
    (typeof children === "string" && DESIGN_FILE.test(children.trim()))
  );
}

/**
 * A paragraph's children with the words right before each design file handed to that file's chip:
 * every other child is as it was.
 */
export function foldSaid(children: ReactNode): ReactNode {
  const all = Children.toArray(children);
  if (!all.some(namesDesignFile)) return children;
  const out: ReactNode[] = [];
  all.forEach((child, index) => {
    const before = out.at(-1);
    if (!namesDesignFile(child) || typeof before !== "string" || before.trim() === "") {
      out.push(child);
      return;
    }
    // From a word's start, no further back than a name reaches.
    const from = Math.max(0, before.length - NAME_REACH);
    const at = from === 0 ? 0 : before.indexOf(" ", from) + 1;
    out[out.length - 1] = before.slice(0, at);
    out.push(
      <SaidFold before={before.slice(at)} key={`said-${String(index)}`}>
        {child}
      </SaidFold>,
    );
  });
  return out;
}
