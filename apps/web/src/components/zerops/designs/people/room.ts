/**
 * Everyone who has a design open, as the canvas meets them: the people (each through their own
 * Mate, joined by HQ) and those people's Mates drawing. One interface, `DesignRoom`, in the
 * canvas's words; what answers it (HQ's structure socket, the test page's loop) is chosen where the
 * canvas is mounted. Nothing in it is stored or is a record: a room is who is here now, and after a
 * gap the next word sets it right. Files never travel here: each person's own Mate takes the
 * others' changes and the design's stream brings them.
 */
import type { NodeId } from "@t3tools/shared/design/model";

/** A point on a screen, in the screen's own CSS pixels from its top left. */
export interface RoomPoint {
  /** The screen's file: `home.html`. */
  readonly s: string;
  readonly x: number;
  readonly y: number;
}

/** Elements on one screen: what is selected, or the one whose words are being typed. */
export interface RoomElements {
  readonly s: string;
  readonly n: ReadonlyArray<NodeId>;
}

/** One of a person's own Mate's hands, as their canvas places it. */
export interface RoomHand {
  readonly id: string;
  readonly name: string;
  /** The tint its face wears, as `MateFace` takes it. */
  readonly face: string;
  readonly by: "mate" | "subagent" | "crewmate";
  readonly of: string | null;
  /** Where it rests, on its screen. */
  readonly at: RoomPoint;
}

/**
 * What a person says of themselves. Each member replaces the one said before; null takes it away;
 * a member left out stays as it was.
 */
export interface RoomHere {
  /** The pointer over a screen; null off every screen or off the canvas. */
  readonly p?: RoomPoint | null;
  readonly sel?: RoomElements | null;
  readonly typing?: RoomElements | null;
  readonly hands?: ReadonlyArray<RoomHand> | null;
}

/** Someone else who has the design open. */
export interface RoomPerson {
  /** Who they are, across their tabs: one person in two tabs is one. */
  readonly id: string;
  readonly name: string;
  readonly picture: string | null;
  /** What they said of themselves so far, members merged. */
  readonly here: RoomHere;
}

export interface DesignRoom {
  /** Says what of mine changed; the room sends at most about 20 a second and only what changed. */
  readonly say: (here: RoomHere) => void;
  /** Hears the others (never oneself): the whole room at once, then each change. */
  readonly hear: (listener: (people: ReadonlyArray<RoomPerson>) => void) => () => void;
}

/** Only the members that differ from what was said, null for one taken away. */
export function hereChanges(was: RoomHere, now: RoomHere): RoomHere | null {
  const changes: Record<string, unknown> = {};
  const members = new Set([...Object.keys(was), ...Object.keys(now)]);
  for (const member of members) {
    const before = (was as Record<string, unknown>)[member];
    const after = (now as Record<string, unknown>)[member];
    if (JSON.stringify(before) === JSON.stringify(after)) continue;
    changes[member] = after ?? null;
  }
  return Object.keys(changes).length === 0 ? null : (changes as RoomHere);
}
