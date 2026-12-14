/**
 * The pointer over the conversation's foot, just above the composer at its trailing corner, while
 * anything in this conversation waits on the reader (`waitingPointer`): the amber dot, the one
 * card's title or how many wait, and the way up. Its press goes to the next card in the
 * conversation's order, each press to the one after it. It stands whatever the scroll: it rises in
 * when a card begins to wait and sinks away when the last is answered (`FloatingAction`), floating
 * over the list, so nothing under it moves. Its parent places it.
 */
import { ArrowUpIcon } from "lucide-react";
import { useState } from "react";

import { Dot } from "../ui/dot";
import { FloatingAction } from "../ui/floating-action";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { type PointedCard, WAITING_POINTER_WORDS } from "./waitingPointer.logic";

export function WaitingPointer({
  cards,
  onGo,
}: {
  /** What waits here, top to bottom. */
  readonly cards: ReadonlyArray<Pick<PointedCard, "key" | "title">>;
  /** Takes the reader to the card with this key. */
  readonly onGo: (key: string) => void;
}) {
  // The card the last press went to: the next press goes to the one after it.
  const [went, setWent] = useState<string | null>(null);
  // What it said last while something waited, said on while it sinks away.
  const [shown, setShown] = useState(cards);
  if (cards.length > 0 && cards !== shown) setShown(cards);
  const after = went === null ? -1 : shown.findIndex(({ key }) => key === went);
  const next = shown[(after + 1) % Math.max(1, shown.length)];
  const several = shown.length > 1;
  const pointer = (
    <FloatingAction
      label={WAITING_POINTER_WORDS.label(shown.length)}
      mark={<Dot tone="warning" />}
      onClick={() => {
        if (next === undefined) return;
        setWent(next.key);
        onGo(next.key);
      }}
      shown={cards.length > 0}
      words={several ? WAITING_POINTER_WORDS.count(shown.length) : (next?.title ?? "")}
    >
      <ArrowUpIcon aria-hidden="true" />
    </FloatingAction>
  );
  if (!several || next === undefined) return pointer;
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="flex min-w-0" />}>{pointer}</TooltipTrigger>
      <TooltipPopup side="top">{WAITING_POINTER_WORDS.next(next.title)}</TooltipPopup>
    </Tooltip>
  );
}
