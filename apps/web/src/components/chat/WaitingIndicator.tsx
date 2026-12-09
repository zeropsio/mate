/**
 * The indicator above the composer (`waitingCards`): the faces of who waits in this conversation,
 * an attention dot on a face whose card is out of view, how many wait, and an arrow up or down to
 * the next waiting card out of view. Quiet while every waiting card is in view: the same place and
 * size, only its ink changes. Its press opens the list of what waits, newest first — who, the
 * work's title and the need word, the first marked — and a row goes to its card. Its parent places it across
 * the composer's width, just above it, in a line that may hold other parts beside it; it never
 * changes the composer's height.
 */
import type { ProcessMate } from "@t3tools/client-runtime/zerops/work/processSteps";
import {
  waitingCards,
  type CardSide,
  type WaitSource,
} from "@t3tools/client-runtime/zerops/work/waitingCards";
import { WAITING_CARDS_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { ChevronDownIcon, ChevronUpIcon } from "lucide-react";
import { useCallback, useMemo, useState } from "react";

import { cn } from "~/lib/utils";
import { Button } from "../ui/button";
import { Dot } from "../ui/dot";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { Row } from "../ui/row";
import { Text } from "../ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { MateFace } from "../zerops/primitives";

export interface WaitingIndicatorProps {
  /** The open conversation, and whether it is its Mate's main one. */
  readonly conversation: { readonly id: string; readonly main: boolean };
  /** What waits on the reader with this conversation's Mate, each with who asks. */
  readonly waits: ReadonlyArray<WaitSource<ProcessMate>>;
  /** Where each waiting card was last seen against the view, by its wait's key. */
  readonly sides: Readonly<Record<string, CardSide>>;
  /** The waits' keys as the conversation draws their cards, top to bottom (`waitingCards`). */
  readonly order: ReadonlyArray<string>;
  /** Takes the person to the card of the wait with this key. */
  readonly onGo: (key: string) => void;
  /** Opened at first paint (a harness's state). */
  readonly defaultOpen?: boolean | undefined;
}

/** The pill's own look: a 32 px pill on the card's ground, lifted while something is out of view. */
const PILL =
  "flex h-8 rounded-full bg-card text-line font-semibold whitespace-nowrap tabular-nums ring-1 ring-inset";

export function WaitingIndicator({
  conversation,
  waits,
  sides,
  order,
  onGo,
  defaultOpen = false,
}: WaitingIndicatorProps) {
  const view = useMemo(
    () => waitingCards({ conversation, waits, sides, order }),
    [conversation, order, sides, waits],
  );
  const [open, setOpen] = useState(defaultOpen);
  // The list hangs from the line the parent lays across the composer's width, not from the pill's
  // own box, so it keeps to the composer's width whatever stands beside the pill on that line.
  const [row, setRow] = useState<HTMLElement | null>(null);
  const onIndicator = useCallback((node: HTMLDivElement | null) => {
    setRow(node?.parentElement ?? null);
  }, []);
  if (view === null) return null;
  const quiet = view.next === null;
  const Way = view.next?.way === "down" ? ChevronDownIcon : ChevronUpIcon;
  return (
    <div
      className="pointer-events-none flex justify-end"
      data-waiting-indicator=""
      ref={onIndicator}
    >
      <Popover onOpenChange={setOpen} open={open}>
        <Tooltip>
          <TooltipTrigger
            render={
              <PopoverTrigger
                render={
                  <Button
                    aria-label={WAITING_CARDS_WORDS.said(view.count)}
                    className="pointer-events-auto"
                    shape="round"
                    variant="bare"
                  />
                }
              />
            }
          >
            <span
              className={cn(
                PILL,
                quiet
                  ? "text-muted-foreground ring-foreground/9"
                  : "text-foreground shadow-lg/8 ring-foreground/12",
              )}
              data-quiet={quiet ? "" : undefined}
            >
              <span className="flex items-center gap-2 rounded-full ps-1.5 pe-2.5 transition-colors duration-150 ease-out-strong in-data-popup-open:bg-item-hover motion-reduce:transition-none [@media(hover:hover)]:in-[button:hover]:bg-item-hover">
                <span className="flex items-center gap-1.5">
                  {view.faces.map(({ who, off }) => (
                    <span className="flex items-center gap-1" key={who.id}>
                      {off ? <Dot size="sm" tone="warning" /> : null}
                      <MateFace
                        shape={who.shape}
                        size={20}
                        state={off ? "needs" : "idle"}
                        tint={who.tint}
                      />
                    </span>
                  ))}
                </span>
                <span className="font-medium text-muted-foreground">{view.count}</span>
                <Way
                  aria-hidden="true"
                  className={cn("size-3.5", quiet ? "text-muted-foreground/70" : "text-foreground")}
                />
              </span>
            </span>
          </TooltipTrigger>
          {open ? null : <TooltipPopup side="top">{WAITING_CARDS_WORDS.opens}</TooltipPopup>}
        </Tooltip>
        <PopoverPopup
          align="end"
          anchor={row}
          aria-label={WAITING_CARDS_WORDS.said(view.count)}
          className="w-101 max-w-(--anchor-width)"
          padding="compact"
          side="top"
          sideOffset={8}
        >
          <ul className="m-0 grid list-none grid-cols-[auto_minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 p-0 [--row-pad-x:--spacing(3)] [--row-pad-y:--spacing(2)]">
            {view.cards.map((card) => (
              <li className="col-span-full grid grid-cols-subgrid" key={card.key}>
                <Row
                  columns
                  onClick={() => {
                    setOpen(false);
                    onGo(card.key);
                  }}
                  picked={card.marked}
                  pressable
                  render={<button type="button" />}
                >
                  {/* A title takes two lines before it is cut; the face and the need word keep to its first. */}
                  <span aria-hidden="true" className="grid size-6 place-items-center self-start">
                    <MateFace shape={card.who.shape} size={20} state="needs" tint={card.who.tint} />
                  </span>
                  <Text
                    className="line-clamp-2 min-w-0 self-baseline"
                    render={<span />}
                    variant="heading"
                  >
                    {card.title}
                  </Text>
                  <span className="self-baseline text-line font-medium whitespace-nowrap text-status-attention-text">
                    {card.need}
                  </span>
                </Row>
              </li>
            ))}
          </ul>
        </PopoverPopup>
      </Popover>
    </div>
  );
}
