/**
 * Where the people's name plates stand so none lies over another (as the hands' do): plates over
 * one element (two people holding the same headline) stand one above the other, in the room's
 * order; pointers close together keep one name where it is and step the others' down a lane.
 * Pure: by person id, the lane of each plate, 0 for one that stands alone.
 */
import type { RoomPerson } from "~/zerops/designs/designRoom";

/** How near two pointers' tips stand, in the stage's pixels, before their plates would touch. */
const NEAR_X = 180;
const NEAR_Y = 30;

export interface PlateLanes {
  /** The plate over what each person holds or types in. */
  readonly held: ReadonlyMap<string, number>;
  /** The plate beside each person's pointer. */
  readonly pointer: ReadonlyMap<string, number>;
}

export function plateLanes(people: ReadonlyArray<RoomPerson>, zoom: number): PlateLanes {
  const held = new Map<string, number>();
  const over = new Map<string, number>();
  for (const person of people) {
    const on = person.here.typing ?? person.here.sel ?? null;
    const first = on?.n[0];
    if (!on || first === undefined) continue;
    const key = `${on.s}\u0000${first}`;
    const lane = over.get(key) ?? 0;
    over.set(key, lane + 1);
    if (lane > 0) held.set(person.id, lane);
  }
  const pointer = new Map<string, number>();
  const placed: Array<{
    readonly s: string;
    readonly x: number;
    readonly y: number;
    lane: number;
  }> = [];
  for (const person of people) {
    const at = person.here.p;
    if (!at) continue;
    const near = placed.filter(
      (one) =>
        one.s === at.s &&
        Math.abs(one.x - at.x) * zoom < NEAR_X &&
        Math.abs(one.y - at.y) * zoom < NEAR_Y * (one.lane + 1),
    );
    const lane = near.length === 0 ? 0 : Math.max(...near.map((one) => one.lane)) + 1;
    placed.push({ s: at.s, x: at.x, y: at.y, lane });
    if (lane > 0) pointer.set(person.id, lane);
  }
  return { held, pointer };
}
