/**
 * Who of a Mate draws in a design now, as the Mate tells it to the design's room through HQ
 * (mate-hq `spec/mate-link.md` "Design changes", `design-hands`; `spec/live.md` "Design rooms",
 * `mates`). HQ reads none of a hand's members: the Mate writes them, every other canvas of the
 * design reads them (`readToldHands`), and names them as the Mate's own canvas does.
 */

/** One writer of the Mate at work in the design: its turn's own, a crewmate's, a subagent. */
export interface ToldHand {
  /** One per writer while it works. */
  readonly id: string;
  /** The design's file it is on: `home.html`; null while nothing it did named one. */
  readonly screen: string | null;
  /** Its last touch was a look at the screen, not a write. */
  readonly looking: boolean;
  /** A write of it is under way now. */
  readonly writing: boolean;
  /** The turn's own writer, waiting for the subagents it started. */
  readonly waiting: boolean;
  /** It writes the design in another copy of the code. */
  readonly copy: boolean;
  /** The kind of the call it runs now (`read`, `command`, `edit`); absent while none runs. */
  readonly step?: string;
  /** A subagent: what it was started for, as its agent titled it; null for no subagent or no title. */
  readonly task: string | null;
  readonly helper: boolean;
  /** The crewmate whose conversation it is, by name; null for the Mate's own. */
  readonly crewmate: string | null;
}

/** HQ's bounds of one Mate's hands in one design: their count and their JSON text in bytes. */
export const TOLD_HANDS_MOST = 16;
export const TOLD_HANDS_BYTES = 4096;
const ID_MOST = 128;
const SCREEN_MOST = 256;
const STEP_MOST = 24;
const TASK_MOST = 120;
const NAME_MOST = 80;

/** A hand the Mate may tell, with what decides whether it stays when more draw than fit. */
export interface HandToTell {
  readonly hand: ToldHand;
  /** When it last touched the design (its call's place in the conversation); 0 for not yet. */
  readonly moved: number;
}

const cut = (words: string, most: number) =>
  words.length <= most ? words : `${words.slice(0, most - 1).trimEnd()}…`;

const bytesOf = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length;

/**
 * The hands a Mate tells of one design, within HQ's bounds, so a frame of them never breaks its
 * link. Words are cut to their own bounds. Where more draw than fit, those writing now stay
 * first, then those told the last time (`toldBefore`, by id), then those that moved last, ties
 * by id: the set told does not churn while nothing changes. They keep the order they came in.
 */
export function handsToTell(
  hands: ReadonlyArray<HandToTell>,
  toldBefore: ReadonlySet<string>,
): ReadonlyArray<ToldHand> {
  const bounded = hands.flatMap(({ hand, moved }, at) => {
    if (hand.id.length > ID_MOST) return [];
    const { step, ...rest } = hand;
    const kept: ToldHand = {
      ...rest,
      screen: hand.screen !== null && hand.screen.length > SCREEN_MOST ? null : hand.screen,
      task: hand.task === null ? null : cut(hand.task, TASK_MOST),
      crewmate: hand.crewmate === null ? null : cut(hand.crewmate, NAME_MOST),
      ...(step === undefined || step.length > STEP_MOST ? {} : { step }),
    };
    return [{ hand: kept, moved, at }];
  });
  const ranked = bounded.toSorted(
    (a, b) =>
      Number(b.hand.writing) - Number(a.hand.writing) ||
      Number(toldBefore.has(b.hand.id)) - Number(toldBefore.has(a.hand.id)) ||
      b.moved - a.moved ||
      (a.hand.id < b.hand.id ? -1 : a.hand.id > b.hand.id ? 1 : 0),
  );
  const kept = ranked.slice(0, TOLD_HANDS_MOST);
  const told = () => kept.toSorted((a, b) => a.at - b.at).map(({ hand }) => hand);
  while (kept.length > 0 && bytesOf(told()) > TOLD_HANDS_BYTES) kept.pop();
  return told();
}

/** Whether two sets of hands say the same, hand by hand. */
export const sameToldHands = (a: ReadonlyArray<ToldHand>, b: ReadonlyArray<ToldHand>): boolean =>
  a.length === b.length &&
  a.every((one, at) => {
    const other = b[at]!;
    return (
      one.id === other.id &&
      one.screen === other.screen &&
      one.looking === other.looking &&
      one.writing === other.writing &&
      one.waiting === other.waiting &&
      one.copy === other.copy &&
      one.step === other.step &&
      one.task === other.task &&
      one.helper === other.helper &&
      one.crewmate === other.crewmate
    );
  });

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const wordsOrNull = (value: unknown, most: number): string | null | undefined =>
  value === null
    ? null
    : typeof value === "string" && value.length > 0 && value.length <= most
      ? value
      : undefined;

/**
 * A Mate's hands as HQ relays them unread: each hand read whole or left out, at most HQ's count,
 * so nothing another Mate sends can break the canvas.
 */
export function readToldHands(value: unknown): ReadonlyArray<ToldHand> {
  if (!Array.isArray(value)) return [];
  return value.slice(0, TOLD_HANDS_MOST).flatMap((one): ReadonlyArray<ToldHand> => {
    if (!isRecord(one)) return [];
    const id = wordsOrNull(one.id, ID_MOST);
    const screen = wordsOrNull(one.screen, SCREEN_MOST);
    const task = wordsOrNull(one.task, TASK_MOST);
    const crewmate = wordsOrNull(one.crewmate, NAME_MOST);
    const flags = [one.looking, one.writing, one.waiting, one.copy, one.helper];
    if (
      typeof id !== "string" ||
      screen === undefined ||
      task === undefined ||
      crewmate === undefined ||
      !flags.every((flag) => typeof flag === "boolean")
    )
      return [];
    const step = typeof one.step === "string" && one.step.length <= STEP_MOST ? one.step : null;
    return [
      {
        id,
        screen,
        looking: one.looking === true,
        writing: one.writing === true,
        waiting: one.waiting === true,
        copy: one.copy === true,
        ...(step === null ? {} : { step }),
        task,
        helper: one.helper === true,
        crewmate,
      },
    ];
  });
}
