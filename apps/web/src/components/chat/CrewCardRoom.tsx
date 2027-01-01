/**
 * A crew's card's room at the conversation's end while the crew's feed is still read: HQ's digest
 * names the crew at work (`useCrewCardsComing`), so its card's row stands there at once at the
 * height the card last stood at the end of this conversation. The words come with the card's room,
 * and the card takes it: on a Mate whose first crew frame comes after the conversation's wait is
 * over, the card pushed the words 640 px when it came (2026-12-24). A room a few px off is carried
 * by the end's follow. A conversation whose card was never seen at its end has no room to hold: it
 * waits for the card, and none is drawn that may not come.
 *
 * Its head is the crew's name, as the digest has it, over a quiet body: nothing a press acts on.
 *
 * A task's card in an answer (`CrewRunChangeCard`) holds its room alike, by the card's own key: on
 * a fresh open two offers came 1.2 s after the words and pushed them 760 px (2026-12-31).
 */
import type { CrewRunHere } from "@t3tools/client-runtime/zerops/crew/crews";
import { createContext, type RefObject, use, useEffect } from "react";

import type { CrewCardComing } from "~/zerops/crew/useCrew";
import { readCrewCardRoom, writeCrewCardRoom } from "~/zerops/mateIdentityMemory";
import { Card } from "../ui/card";
import { Text } from "../ui/text";
import type { MessagesTimelineRow } from "./timelineRows/row";

/**
 * Whether a crew's card's room is known: it stood at the end of the conversation `room` when that was
 * last seen, or `room` is a task's card seen before.
 */
export function crewCardRoomKnown(room: string): boolean {
  return readCrewCardRoom(room) !== undefined;
}

/**
 * The coming cards as runs of the conversation (`crewRunsIn`), each the row of its room: at the
 * conversation's end, where a run that works stands with nothing of its own to follow.
 */
export function crewRunsComing(
  comings: ReadonlyArray<CrewCardComing>,
  now: string,
): ReadonlyArray<CrewRunHere> {
  return comings.map(({ crewId, name }) => ({
    runId: `coming:${crewId}`,
    crewId,
    taskId: null,
    take: null,
    title: name,
    startedAt: now,
    live: true,
    itemId: null,
    landedAt: null,
    coming: true,
  }));
}

/** A coming card's room: the card's ground at the height kept by `room`, what it is of at its head. */
export function CrewCardRoom({ room, title }: { readonly room: string; readonly title: string }) {
  return (
    <Card
      aria-hidden
      data-crew-card-room
      style={{ height: readCrewCardRoom(room) }}
      variant="default"
    >
      <Text className="block px-4 pt-3.5" truncate variant="label">
        {title}
      </Text>
    </Card>
  );
}

/** The row of the crew's card that stands at the conversation's end, by its id; `null` for none. */
export const TimelineEndCardCtx = createContext<string | null>(null);

/**
 * The crew's card at the conversation's end, by its row's id (`TimelineEndCardCtx`); and where a
 * crew's card stands here but not at the end, its room is forgotten: a room at the end would not
 * hold its place.
 */
export function useCrewCardAtEnd(
  rows: ReadonlyArray<MessagesTimelineRow>,
  conversation: string,
): string | null {
  const last = rows.findLast((row) => row.kind !== "seam");
  const end = last?.kind === "crew-run" && last.run.coming !== true ? last.id : null;
  const above =
    end === null && rows.some((row) => row.kind === "crew-run" && row.run.coming !== true);
  useEffect(() => {
    if (above) writeCrewCardRoom(conversation, null);
  }, [above, conversation]);
  return end;
}

/**
 * Remembers how tall the crew's card in `rowId` stands while it is the conversation's end
 * (`TimelineEndCardCtx`): written once its size rests, not on each step of its height.
 */
export function useCrewCardRoomKept(
  rowId: string,
  conversation: string,
  cardRef: RefObject<HTMLElement | null>,
  /** The card is drawn in `cardRef`. */
  drawn: boolean,
): void {
  useCardRoomKept(use(TimelineEndCardCtx) === rowId && drawn ? conversation : null, cardRef);
}

/** Remembers how tall the card in `cardRef` stands, as `room`; nothing while `room` is `null`. */
export function useCardRoomKept(room: string | null, cardRef: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const card = cardRef.current;
    if (room === null || card === null || typeof ResizeObserver === "undefined") return;
    let rest = 0;
    const sizes = new ResizeObserver(() => {
      // Its height steps a frame at a time as it changes: remembered once it rests.
      clearTimeout(rest);
      rest = window.setTimeout(() => {
        writeCrewCardRoom(room, Math.round(card.getBoundingClientRect().height));
      }, REST_MS);
    });
    sizes.observe(card);
    return () => {
      clearTimeout(rest);
      sizes.disconnect();
    };
  }, [cardRef, room]);
}

/** How long a card's size stays the same before it is taken as its rest: past one height step. */
const REST_MS = 300;
