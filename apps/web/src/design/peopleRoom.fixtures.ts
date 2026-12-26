/**
 * The test page's design room: a loop in memory that answers `DesignRoom` as HQ's structure socket
 * does for a web that reads seats (spec/live.md, "Design rooms"): what each seat says is merged
 * member by member and passed to the others at most once a tick, only when someone moved; to each
 * seat every seat but its own; leaving takes it away.
 */
import type { ToldHand } from "@t3tools/shared/design/toldHands";

import type {
  DesignRoom,
  RoomHere,
  RoomMate,
  RoomMateHands,
  RoomSeat,
} from "~/zerops/designs/designRoom";

/** As HQ merges what a person says: member by member, null taking one away. */
function mergeHere(was: RoomHere, said: RoomHere): RoomHere {
  const next: Record<string, unknown> = { ...was };
  for (const [member, value] of Object.entries(said)) {
    if (value === undefined) continue;
    if (value === null) delete next[member];
    else next[member] = value;
  }
  return next as RoomHere;
}

/** HQ passes a room's moves on at most once in this long. */
const TICK_MS = 50;

/** One person at one Mate: their end of the room, the same for every tab of theirs at it. */
export interface LoopSeat {
  readonly personId: string;
  readonly called: string;
  readonly picture: string | null;
  /** The Mate the person draws through, by its face; null to look without one. */
  readonly mate: (RoomMate & { readonly id: string }) | null;
}

export interface LoopRoom {
  readonly join: (seat: LoopSeat) => DesignRoom & { readonly leave: () => void };
  /** A Mate tells who of it draws here now, the whole set; none for nobody (its link ended too). */
  readonly tellHands: (mate: string, hands: ReadonlyArray<ToldHand>) => void;
}

export function loopRoom(): LoopRoom {
  const seats = new Map<string, RoomSeat>();
  const mates = new Map<string, RoomMate>();
  const ears = new Set<{
    readonly seat: LoopSeat;
    readonly id: string;
    readonly listener: (seats: ReadonlyArray<RoomSeat>) => void;
  }>();
  const drawing = new Map<string, RoomMateHands>();
  const handEars = new Set<(mates: ReadonlyArray<RoomMateHands>) => void>();
  let queued: ReturnType<typeof setTimeout> | null = null;
  const others = (id: string) => [...seats.values()].filter((one) => one.id !== id);
  const tell = () => {
    queued = null;
    for (const ear of ears) ear.listener(others(ear.id));
    for (const ear of handEars) ear([...drawing.values()]);
  };
  const moved = () => {
    queued ??= setTimeout(tell, TICK_MS);
  };
  const mateOf = (mateId: string) => mates.get(mateId) ?? null;
  return {
    tellHands: (mate, hands) => {
      if (hands.length === 0) drawing.delete(mate);
      else drawing.set(mate, { mate, hands });
      moved();
    },
    join: (seat) => {
      const id = `${seat.personId}\u0000${seat.mate?.id ?? ""}`;
      if (seat.mate) mates.set(seat.mate.id, seat.mate);
      if (!seats.has(id))
        seats.set(id, {
          id,
          personId: seat.personId,
          called: seat.called,
          picture: seat.picture,
          mateId: seat.mate?.id ?? null,
          here: {},
        });
      moved();
      let left = false;
      const mine = new Set<unknown>();
      const reader = { personId: seat.personId, mateId: seat.mate?.id ?? null };
      return {
        // Everyone the shared room has seen, by their own picture.
        pictureOf: (personId: string) =>
          [...seats.values()].find((one) => one.personId === personId)?.picture ?? null,
        say: (here: RoomHere) => {
          const was = seats.get(id);
          if (left || !was) return;
          seats.set(id, { ...was, here: mergeHere(was.here, here) });
          moved();
        },
        reader: () => reader,
        mateOf,
        hear: (listener) => {
          const ear = { seat, id, listener };
          ears.add(ear);
          mine.add(ear);
          listener(others(id));
          return () => {
            ears.delete(ear);
            mine.delete(ear);
          };
        },
        hearHands: (listener) => {
          handEars.add(listener);
          mine.add(listener);
          listener([...drawing.values()]);
          return () => {
            handEars.delete(listener);
            mine.delete(listener);
          };
        },
        leave: () => {
          left = true;
          for (const ear of [...ears]) if (mine.has(ear)) ears.delete(ear);
          for (const ear of handEars) if (mine.has(ear)) handEars.delete(ear);
          seats.delete(id);
          moved();
        },
      };
    },
  };
}
