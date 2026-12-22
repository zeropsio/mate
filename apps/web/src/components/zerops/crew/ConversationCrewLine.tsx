/**
 * A Mate's crew line on its conversation's composer: whether its crews run, who works, how far its
 * run is and what it needs of the reader, in every conversation of the Mate, for as long as one of
 * its crews has a pulse (its run on, starting or up next), never by scroll. One line per Mate
 * (`mateCrewPulse`), drawn by `CrewPulseRow`. It takes its own room at the composer's top, so the
 * conversation's end stands above it; what waits on the reader stands at its end with the press its
 * run's card offers, in place of the clock; the rest of the line opens the crews card over it.
 *
 * It comes and goes in a 200 ms glide of its height, the conversation keeping its place at the end;
 * standing when the conversation opens, or with reduced motion, it is placed.
 */
import type { CrewPulseLine } from "@t3tools/client-runtime/zerops/crew/crewPulse";
import { type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from "react";

import { COMPOSER_ATTACHED_OUTLINE } from "~/components/chat/composerAttached";
import { type CrewsCardFrom, crewsCardHandle } from "~/components/chat/appBar/crewsCard";
import { Button } from "~/components/ui/button";
import { type PopoverHandle, PopoverTrigger } from "~/components/ui/popover";
import { cn } from "~/lib/utils";
import { prefersReducedMotion } from "~/lib/reducedMotion";

import { useConversationCrewLine } from "./crewPulseReads";
import { CrewPulseRow } from "./CrewPulseRow";

/** The line's glide, in and out: the motion scale's base step, easing out. */
const GLIDE = { duration: 200, easing: "cubic-bezier(0.23, 1, 0.32, 1)" } as const;

/**
 * The line can stand before the top bar has drawn the card it opens, and a trigger's press opens
 * only a card that is drawn. A press nothing answered is held on the handle: the card opens as it
 * comes.
 */
function holdPress(handle: PopoverHandle<CrewsCardFrom>, line: string) {
  if (handle.isOpen) return;
  queueMicrotask(() => {
    if (!handle.isOpen) handle.open(line);
  });
}

/**
 * A crew line on the composer's top edge, as the conversation's footer and its design page draw
 * it: `line` `null` while no crew of the Mate has a pulse. It holds the last line while it glides
 * away, and is placed without a glide where it stands from its first frame, or while its
 * conversation is still placed out of sight.
 */
export function CrewLineDrawer({
  line,
  named,
  end = null,
  handle,
  held = false,
}: {
  readonly line: CrewPulseLine | null;
  /** The Mate has several crews: the crew's name leads its words. */
  readonly named: boolean;
  /** The one press of what waits on the reader, in place of the clock; `null` for none. */
  readonly end?: ReactNode;
  /** The crews card the line opens (`crewsCardHandle`); absent, the line is no press. */
  readonly handle?: PopoverHandle<CrewsCardFrom> | undefined;
  /** The composer's room is held unseen while who writes here is read: the line waits unseen too. */
  readonly held?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const words = useId();
  // The line drawn: the Mate's, else the last one while it glides away.
  const [shown, setShown] = useState(line);
  const [leaving, setLeaving] = useState(false);
  if (line !== null && (line !== shown || leaving)) {
    setShown(line);
    setLeaving(false);
  } else if (line === null && shown !== null && !leaving) setLeaving(true);
  const present = shown !== null && !leaving;
  // Whether a line stood in the frame before: one standing in the first frame drawn is placed.
  const wasPresent = useRef(present);
  const gone = () => {
    setShown(null);
    setLeaving(false);
  };
  useLayoutEffect(() => {
    const node = ref.current;
    const before = wasPresent.current;
    wasPresent.current = present;
    if (node === null || before === present) return;
    // A glide still running is taken up where it stands: a line can come and go in a moment.
    const running = node.getAnimations();
    const from = running.length > 0 ? node.getBoundingClientRect().height : present ? 0 : null;
    for (const glide of running) glide.cancel();
    const to = present ? node.getBoundingClientRect().height : 0;
    const start = from ?? node.getBoundingClientRect().height;
    // A conversation still placed out of sight places its line with it.
    const placing =
      node
        .closest("[data-conversation-footer]")
        ?.parentElement?.querySelector("[data-timeline-placing]") != null;
    if (Math.abs(start - to) < 1 || placing || prefersReducedMotion()) {
      if (!present) gone();
      return;
    }
    node.style.overflow = "clip";
    const glide = node.animate([{ height: `${start}px` }, { height: `${to}px` }], GLIDE);
    glide.onfinish = () => {
      node.style.overflow = "";
      if (!present) gone();
    };
  }, [present]);
  if (shown === null) return <div ref={ref} />;
  // With a press of its own the line draws no clock (`false`): the press stands beside the line's
  // own press, never inside it.
  const row = <CrewPulseRow end={end === null ? undefined : false} line={shown} named={named} />;
  return (
    <div
      ref={ref}
      aria-hidden={leaving ? true : undefined}
      className={cn(held && "invisible")}
      data-composer-crew-line={shown.state}
      inert={leaving}
    >
      <div className="chat-composer-drawer-slot">
        <div
          className={cn(
            "chat-composer-drawer-surface chat-composer-drawer-attached flex min-h-10 items-center gap-2 ps-3",
            // Its press stands as far from the card's end as from its top and bottom.
            end === null ? "pe-3" : "pe-1",
            COMPOSER_ATTACHED_OUTLINE,
          )}
        >
          {handle === undefined ? null : (
            // The whole card is the press, a layer its size under what it says.
            <span className="absolute inset-x-0 top-0 bottom-(--chat-composer-attachment-overlap) flex">
              <PopoverTrigger
                aria-labelledby={words}
                handle={handle}
                onClick={(event) => holdPress(handle, event.currentTarget.id)}
                payload="line"
                render={<Button className="group/line flex-1" shape="card" variant="bare" />}
              >
                {/* Lit under the pointer, and while the crews card it opened stands. */}
                <span className="block size-full rounded-card transition-colors duration-150 ease-out-strong group-data-popup-open/line:bg-item-hover pointer-fine:group-hover/line:bg-item-hover motion-reduce:transition-none" />
              </PopoverTrigger>
            </span>
          )}
          <span className="pointer-events-none relative flex min-w-0 flex-1" id={words}>
            {row}
          </span>
          {end === null ? null : <span className="relative flex shrink-0">{end}</span>}
        </div>
      </div>
    </div>
  );
}

/**
 * The crew line of the Mate living in `environmentId` on this conversation's composer
 * (`useConversationCrewLine`), its press at its end and the crews card one press away.
 */
export function ConversationCrewLine({
  held,
  ...reading
}: Parameters<typeof useConversationCrewLine>[0] & {
  /** The composer's room is held unseen while who writes here is read. */
  readonly held: boolean;
}) {
  const { line, named, press, dialog } = useConversationCrewLine(reading);
  const handle = crewsCardHandle(reading.environmentId);
  // Left, the Mate's conversation takes its card along, held or open: coming back opens nothing.
  useEffect(() => () => handle.close(), [handle]);
  return (
    <>
      <CrewLineDrawer
        end={
          press === null ? null : (
            <Button
              disabled={press.disabled}
              onClick={(event) => press.onPress(event.currentTarget)}
              size="sm"
              variant={press.variant}
            >
              {press.label}
            </Button>
          )
        }
        handle={handle}
        held={held}
        line={line}
        named={named}
      />
      {dialog}
    </>
  );
}
