/**
 * What changed while the person was away, said once as they open the design again: the screens
 * the project saved since they last left it, by whom, and those taken away. Their own saves at this
 * Mate are no news to them, nor is what was saved just after they left: it was on their canvas as
 * they did. Every hand is named once, as every surface names a seat (`seatNames`): "Ana", "Ana ·
 * Juno" where she drew through two Mates, "You · Mira" for their own other seat. Past three
 * screens, or a screen changed more than once, changes are counted ("6 changes on Guestbook").
 */
import { designFileKind } from "@t3tools/shared/design/format";
import { fileWords } from "@t3tools/shared/design/naming";
import { listWords, oneOrMany } from "@t3tools/shared/listWords";

/** The longest a design drawn on waits to be saved. */
const SAVED_WITHIN_MS = 20_000;
/** The most screens named one by one; past it they are counted. */
const NAMED = 3;

/** One sitting of the design's history, as `DesignSitting` holds it. */
export interface AwaySitting {
  readonly at: string;
  readonly files: ReadonlyArray<string>;
  /** What its screens were called then, by file. */
  readonly names?: Readonly<Record<string, string>> | undefined;
  readonly by: ReadonlyArray<{
    readonly kind: string;
    readonly id: string;
    readonly name: string;
    /** A person's: the Mate they drew through, by its project. */
    readonly mate?: string | undefined;
  }>;
}

export function awayLine(input: {
  readonly sittings: ReadonlyArray<AwaySitting>;
  /** When the person last left the design; undefined on a first visit, which says nothing. */
  readonly since: string | undefined;
  /** Who reads it, and through which Mate. */
  readonly viewer: { readonly personId: string | null; readonly mateId: string | null };
  /** What a screen is called among the others; null for one the design no longer has. */
  readonly nameOf: (file: string) => string | null;
  /** A Mate's name by its project; null where it is not known. */
  readonly mateName: (mateId: string) => string | null;
}): string | null {
  const since = input.since;
  if (since === undefined) return null;
  const { personId, mateId } = input.viewer;
  /** How often each screen changed, and what a taken-away one was called. */
  const changes = new Map<string, number>();
  const calledThen = new Map<string, string>();
  /** Each hand once: a person by their seat, a Mate by itself. */
  const hands = new Map<string, AwaySitting["by"][number]>();
  for (const sitting of input.sittings) {
    if (Date.parse(sitting.at) <= Date.parse(since) + SAVED_WITHIN_MS) continue;
    const mine = (one: AwaySitting["by"][number]) =>
      one.kind === "person" && one.id === personId && (one.mate ?? mateId) === mateId;
    const others = sitting.by.filter((one) => !mine(one));
    if (sitting.by.length > 0 && others.length === 0) continue;
    const screens = sitting.files.filter((file) => designFileKind(file) === "screen");
    if (screens.length === 0) continue;
    for (const one of others) hands.set(`${one.kind}:${one.id}:${one.mate ?? ""}`, one);
    for (const file of screens) {
      changes.set(file, (changes.get(file) ?? 0) + 1);
      const then = sitting.names?.[file];
      if (then !== undefined && !calledThen.has(file)) calledThen.set(file, then);
    }
  }
  if (changes.size === 0) return null;
  // A person named with their Mate only where they drew through two.
  const matesOf = new Map<string, Set<string>>();
  for (const one of hands.values())
    if (one.kind === "person" && one.mate !== undefined)
      matesOf.set(one.id, (matesOf.get(one.id) ?? new Set()).add(one.mate));
  if (personId !== null && mateId !== null && matesOf.has(personId))
    matesOf.get(personId)!.add(mateId);
  const who = [
    ...new Set(
      [...hands.values()].map((one) => {
        const said = one.kind === "person" && one.id === personId ? "You" : one.name;
        const two = one.kind === "person" && (matesOf.get(one.id)?.size ?? 0) > 1;
        const mate = two && one.mate !== undefined ? input.mateName(one.mate) : null;
        return mate === null ? said : `${said} · ${mate}`;
      }),
    ),
  ];
  const changed: Array<{ name: string; times: number }> = [];
  const removed: string[] = [];
  for (const [file, times] of changes) {
    const name = input.nameOf(file);
    if (name === null) removed.push(calledThen.get(file) ?? fileWords(file));
    else changed.push({ name, times });
  }
  const total = changed.reduce((sum, { times }) => sum + times, 0);
  const counted =
    changed.length > NAMED
      ? [`${String(total)} changes on ${String(changed.length)} pages`]
      : [
          ...(changed.some(({ times }) => times === 1)
            ? [
                `${listWords(changed.filter(({ times }) => times === 1).map(({ name }) => name))} changed`,
              ]
            : []),
          ...changed
            .filter(({ times }) => times > 1)
            .map(({ name, times }) => `${String(times)} changes on ${name}`),
        ];
  const parts = [
    ...counted,
    ...(removed.length === 0
      ? []
      : [
          removed.length > NAMED
            ? `${String(removed.length)} pages were taken away`
            : `${listWords(removed)} ${oneOrMany(removed.length, "was", "were")} taken away`,
        ]),
  ];
  const by = who.length === 0 ? "" : `, by ${listWords(who)}`;
  return `While you were away: ${listWords(parts)}${by}.`;
}
