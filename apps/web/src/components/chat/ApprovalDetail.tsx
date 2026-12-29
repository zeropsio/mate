import { oneOrMany } from "@t3tools/shared/listWords";
import { useLayoutEffect, useMemo, useRef, useState } from "react";

import { cn } from "~/lib/utils";
import { approvalText, type ApprovalTextPart } from "./approvalText";

/**
 * What an approval asks to run, as it will run (`approvalText`): each character a screen would
 * not draw is named in the warning ink, lines wrap so nothing hides to the side, and text too
 * long to lay out at once shows its beginning and its end with how much of the middle is left
 * out. A box that holds more than it shows says so. The composer's approval and a Mate's card on
 * the projects overview show it alike; `compact` is the card's smaller box.
 */
export function ApprovalDetail({
  text,
  label,
  prose = false,
  compact = false,
}: {
  text: string;
  label: string;
  /** A sentence for a person (an app-access request); a command or a path is monospaced. */
  prose?: boolean;
  compact?: boolean;
}) {
  const { parts, tail, hiddenLength } = useMemo(() => approvalText(text), [text]);
  const [headClipped, setHeadClipped] = useState(false);
  const [tailClipped, setTailClipped] = useState(false);
  const box = { label, prose, compact };
  const note = (words: string) => (
    <span className="block text-caption text-warning-foreground">{words}</span>
  );
  if (hiddenLength === 0) {
    return (
      <>
        <ApprovalDetailBox {...box} parts={parts} onClipped={setHeadClipped} />
        {headClipped ? note("Scroll to read all of it.") : null}
      </>
    );
  }
  return (
    <>
      <ApprovalDetailBox {...box} parts={parts} onClipped={setHeadClipped} />
      {note(
        `… ${hiddenLength.toLocaleString()} ${oneOrMany(hiddenLength, "character", "characters")} in the middle not shown. It ends with:`,
      )}
      <ApprovalDetailBox {...box} parts={tail} onClipped={setTailClipped} fromEnd />
      {headClipped || tailClipped ? note("Scroll each part to read all of it.") : null}
    </>
  );
}

/**
 * A text that scrolls in a box of its own, an approval's or a question's: the box takes the focus,
 * so arrow keys read it, and rings while it has it. With it go `tabIndex={0}` and an `aria-label`.
 */
export const SCROLLING_TEXT_CLASS =
  "overflow-y-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/70";

function ApprovalDetailBox({
  parts,
  label,
  prose,
  compact,
  fromEnd = false,
  onClipped,
}: {
  parts: ReadonlyArray<ApprovalTextPart>;
  label: string;
  prose: boolean;
  compact: boolean;
  /** The end of a cut text is what its box is for: it opens on its last line. */
  fromEnd?: boolean;
  onClipped: (clipped: boolean) => void;
}) {
  const ref = useRef<HTMLElement>(null);
  // Each text opens on its own end (the box is kept across approvals), and says whether it holds
  // more than it shows whenever its size changes.
  useLayoutEffect(() => {
    const element = ref.current;
    if (element === null) return;
    if (fromEnd) element.scrollTop = element.scrollHeight;
    const measure = () => onClipped(element.scrollHeight > element.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [fromEnd, onClipped, parts]);
  const Detail = prose ? "span" : "code";
  return (
    <Detail
      ref={ref}
      aria-label={label}
      className={cn(
        "block min-w-0 w-full whitespace-pre-wrap text-muted-foreground",
        SCROLLING_TEXT_CLASS,
        compact ? "max-h-12 text-caption" : "max-h-20 text-line leading-4.5",
        prose ? "font-sans wrap-break-word" : "font-mono wrap-anywhere",
      )}
      tabIndex={0}
    >
      {parts.map((part, index) =>
        part.named ? (
          // oxlint-disable-next-line react/no-array-index-key -- parts never reorder and two may read alike
          <span key={index} className="rounded-mark bg-warning/14 text-warning-foreground">
            {part.text}
          </span>
        ) : (
          part.text
        ),
      )}
    </Detail>
  );
}
