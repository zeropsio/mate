/**
 * The test page's design room: a loop in memory that answers `DesignRoom` as HQ's structure socket
 * does (spec/live.md, "Design rooms"): what each says is merged member by member and passed to the
 * others at most once a tick, only when someone moved; never to oneself; one person in two tabs is
 * one entry; leaving takes them away.
 */
import type { DesignRoom, RoomHere, RoomPerson } from "~/zerops/designs/designRoom";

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

export interface LoopRoom {
  /** One tab of a person: their end of the room. */
  readonly join: (person: Omit<RoomPerson, "here">) => DesignRoom & { readonly leave: () => void };
}

export function loopRoom(): LoopRoom {
  const people = new Map<string, RoomPerson>();
  const ears = new Set<{
    readonly id: string;
    readonly listener: (people: ReadonlyArray<RoomPerson>) => void;
  }>();
  let queued: ReturnType<typeof setTimeout> | null = null;
  const tell = () => {
    queued = null;
    for (const ear of ears) ear.listener([...people.values()].filter((one) => one.id !== ear.id));
  };
  const moved = () => {
    queued ??= setTimeout(tell, TICK_MS);
  };
  return {
    join: (person) => {
      if (!people.has(person.id)) people.set(person.id, { ...person, here: {} });
      moved();
      let left = false;
      const mine = new Set<(people: ReadonlyArray<RoomPerson>) => void>();
      return {
        // Everyone the shared room has seen, by their own picture.
        pictureOf: (id: string) => people.get(id)?.picture ?? null,
        say: (here: RoomHere) => {
          if (left) return;
          const was = people.get(person.id) ?? { ...person, here: {} };
          people.set(person.id, { ...was, here: mergeHere(was.here, here) });
          moved();
        },
        hear: (listener) => {
          const ear = { id: person.id, listener };
          ears.add(ear);
          mine.add(listener);
          listener([...people.values()].filter((one) => one.id !== person.id));
          return () => {
            ears.delete(ear);
            mine.delete(listener);
          };
        },
        leave: () => {
          left = true;
          for (const ear of [...ears]) if (mine.has(ear.listener)) ears.delete(ear);
          people.delete(person.id);
          moved();
        },
      };
    },
  };
}
