/**
 * The pointer over the conversation's foot, just above the composer at its trailing corner, while
 * anything in this conversation waits on the reader (`waitingPointer`): the amber dot, the one
 * card's title or how many wait, and an arrow the way the next card lies (`pointerWay`), none
 * where that is not known. It stands whatever the scroll: it rises in when a card begins to wait
 * and sinks away when the last is answered (`FloatingAction`), floating over the list, so nothing
 * under it moves; while it sinks it says what it said last. Its parent places it.
 */
import { ArrowDownIcon, ArrowUpIcon } from "lucide-react";
import { useState } from "react";

import { Dot } from "../ui/dot";
import { FloatingAction } from "../ui/floating-action";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { type PointedCard, type PointerWay, WAITING_POINTER_WORDS } from "./waitingPointer.logic";

interface Said {
  /** How many cards wait here. */
  readonly count: number;
  /** The card a press goes to. */
  readonly next: Pick<PointedCard, "key" | "title"> | undefined;
  readonly way: PointerWay;
}

export function WaitingPointer({
  onGo,
  ...now
}: Said & {
  /** Takes the reader to the next card. */
  readonly onGo: () => void;
}) {
  const [said, setSaid] = useState<Said>(now);
  const shown = now.count > 0;
  if (shown && (said.count !== now.count || said.next !== now.next || said.way !== now.way))
    setSaid(now);
  const { count, next, way } = shown ? now : said;
  const several = count > 1;
  const pointer = (
    <FloatingAction
      label={WAITING_POINTER_WORDS.label(count)}
      mark={<Dot tone="warning" />}
      onClick={onGo}
      shown={shown}
      words={several ? WAITING_POINTER_WORDS.count(count) : (next?.title ?? "")}
    >
      {way === "up" ? (
        <ArrowUpIcon aria-hidden="true" />
      ) : way === "down" ? (
        <ArrowDownIcon aria-hidden="true" />
      ) : null}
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
