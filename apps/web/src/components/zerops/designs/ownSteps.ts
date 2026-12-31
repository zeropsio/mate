/**
 * The person's own steps on a canvas, as ops on element ids (SAVES-OPS.md): which of them a file
 * shown here is put together from, and the page that makes, by the same fold every Mate makes
 * (`fileNow`), so the canvas and the Mate cannot differ. Pure.
 */
import { holdsStep } from "@t3tools/shared/design/holds";
import type { DesignText } from "@t3tools/shared/design/model";
import type { NodeId, ScreenTree } from "@t3tools/shared/design/model";
import { elementOrder, followNodes, readScreen } from "@t3tools/shared/design/tree";
import {
  fileNow,
  type IdText,
  insertedIds,
  keepsAPage,
  later,
  type Op,
  type OpStep,
  standingOf,
  valueKeyOf,
  worksOn,
} from "@t3tools/shared/design/ops";

/** A step's place in every Mate's order: its seat and its counter. */
export type StepStamp = Pick<OpStep, "seat" | "clock">;

export const stampKey = (stamp: StepStamp): string => `${stamp.seat}:${String(stamp.clock)}`;

/** The ops a step names as taken back. */
const undoneBy = (step: OpStep): ReadonlyArray<StepStamp> =>
  step.ops.flatMap((op) => (op.op === "undo" ? [op.of] : []));

/**
 * An undo of the person's as their Mate made it again once it says it did not take back things
 * somebody built on since (`since`, by the things' ids: `built`): the making of such a thing stays
 * (`keep`), as the Mate's `undoneAgain` keeps it, and the undo of a step with nothing of it left to
 * take back names that step no more. The same step where none of them is its to take back.
 */
export function keptBuiltOn(
  undo: OpStep,
  built: ReadonlySet<string>,
  stepOf: (stamp: StepStamp) => OpStep | undefined,
): OpStep {
  let changed = false;
  const ops = undo.ops.flatMap((op): ReadonlyArray<Op> => {
    const named = op.op === "undo" ? stepOf(op.of) : undefined;
    if (op.op !== "undo" || named === undefined) return [op];
    const keep = new Set(op.keep);
    named.ops.forEach((one, at) => {
      if (one.op === "insert" && built.has(one.id)) keep.add(at);
    });
    if (keep.size === (op.keep?.length ?? 0)) return [op];
    changed = true;
    return keep.size === named.ops.length
      ? []
      : [{ ...op, keep: [...keep].toSorted((a, b) => a - b) }];
  });
  return changed ? { ...undo, ops } : undo;
}

/**
 * The steps a file shown here is put together from, over what the Mate shows: the person's steps
 * it has not taken yet, and the taken ones those take back or bring back (`kept`), so an undo of a
 * step the Mate holds has the step to take back. A step taken back with its undo, both untaken,
 * leaves nothing: the Mate's file never held it. One the file may hold already (`sent`) is folded
 * with its undo.
 */
export function stepsToFold(
  file: string,
  pending: ReadonlyArray<OpStep>,
  kept: ReadonlyMap<string, OpStep>,
  /** Steps sent to the Mate that what the file stands on may hold already (its word came first). */
  sent: ReadonlySet<string> = new Set(),
): ReadonlyArray<OpStep> {
  const mine = pending.filter((step) => step.file === file);
  if (mine.length === 0) return mine;
  const unsent = new Set(mine.map(stampKey));
  const reached = new Map<string, OpStep>();
  const reach = (step: OpStep) => {
    for (const stamp of undoneBy(step)) {
      const key = stampKey(stamp);
      if (unsent.has(key) || reached.has(key)) continue;
      const one = kept.get(key);
      if (one === undefined || one.file !== file) continue;
      reached.set(key, one);
      reach(one);
    }
  };
  for (const step of mine) reach(step);
  // What a step taken back here made stands at every Mate while somebody's later work stands in it
  // (`heldOf`): that work, though the text holds it already, is folded with it again (an id stands
  // once, a value set again is the same), and so is whatever takes that work back.
  const takenBack = new Set([...reached.values(), ...mine].flatMap(undoneBy).map(stampKey));
  const makers = [...reached.values(), ...mine].filter(
    (step) =>
      takenBack.has(stampKey(step)) &&
      step.ops.some((op) => op.op === "insert" || op.op === "make"),
  );
  const addWork = (work: OpStep) => {
    const key = stampKey(work);
    if (unsent.has(key) || reached.has(key)) return;
    reached.set(key, work);
    reach(work);
    for (const one of kept.values())
      if (undoneBy(one).some((stamp) => stampKey(stamp) === key)) addWork(one);
  };
  for (const maker of makers) {
    // What it made is named by its stamp (`s:<seat>:<clock>:<n>`).
    const mark = `"s:${maker.seat}:${String(maker.clock)}:`;
    for (const work of kept.values())
      if (work.file === file && later(work, maker) && JSON.stringify(work.ops).includes(mark))
        addWork(work);
  }
  // Untaken undos of untaken steps, newest first: a pair that cancels goes whole.
  const steps = [...reached.values(), ...mine];
  const cancelled = new Set<string>();
  for (const step of steps.toSorted((a, b) => b.clock - a.clock)) {
    if (cancelled.has(stampKey(step))) continue;
    for (const stamp of undoneBy(step)) cancelled.add(stampKey(stamp));
  }
  const gone = new Set<string>();
  for (const step of mine) {
    const key = stampKey(step);
    if (!cancelled.has(key)) continue;
    const undos = mine.filter((undo) => undoneBy(undo).some((stamp) => stampKey(stamp) === key));
    // Taken back before the Mate's word of it: neither it nor what takes it back reaches the page.
    // An undo of a step the Mate holds, or whose word may have come already (`sent`), stays with all
    // it takes back: folding both gives the page as before it, whether the file holds it or not.
    // So does one that lays a held step's reverse (`overText`).
    const takesHeld = undos.some(
      (undo) =>
        undo.ops.some((op) => op.op !== "undo") ||
        undoneBy(undo).some((stamp) => !unsent.has(stampKey(stamp)) || sent.has(stampKey(stamp))),
    );
    if (takesHeld) continue;
    // What it put in stands at every Mate while anybody's later work may stand in it (`heldOf`):
    // another seat's step after it, or its own seat's after the undo. Such a pair is folded too.
    const workedOn =
      step.ops.some((op) => op.op === "insert" || op.op === "make") &&
      steps.some(
        (other) =>
          other !== step &&
          !undos.includes(other) &&
          (other.seat === step.seat
            ? undos.some((undo) => later(other, undo))
            : later(other, step)),
      );
    if (workedOn) continue;
    // Another folded step between them on one of its values, not taken back by the same undo (a
    // colleague's words over hers), stands on what the pair takes back: the pair is folded with it,
    // as every Mate folds it.
    const values = valuesOf(step);
    const alsoBack = new Set(undos.flatMap(undoneBy).map(stampKey));
    const between = steps.some(
      (other) =>
        other !== step &&
        !undos.includes(other) &&
        !alsoBack.has(stampKey(other)) &&
        later(other, step) &&
        undos.some((undo) => later(undo, other)) &&
        [...valuesOf(other)].some((value) => values.has(value)),
    );
    if (between) continue;
    gone.add(key);
    for (const undo of undos) gone.add(stampKey(undo));
  }
  // An undo goes only with everything it takes back: where one of those stays (one undo of a drawn
  // box and its move, the box kept), the undo stays, and so does all it names.
  const folded = new Set(steps.map(stampKey));
  for (let moved = true; moved;) {
    moved = false;
    for (const undo of mine) {
      const named = undoneBy(undo)
        .map(stampKey)
        .filter((one) => folded.has(one));
      if (!gone.has(stampKey(undo)) || named.every((one) => gone.has(one))) continue;
      gone.delete(stampKey(undo));
      for (const one of named) gone.delete(one);
      moved = true;
    }
  }
  return steps
    .filter((step) => !gone.has(stampKey(step)))
    .toSorted((a, b) => a.clock - b.clock || (a.seat < b.seat ? -1 : 1));
}

/**
 * Of others' steps heard, those drawn over a Mate's text, by stamp: one the text holds is in it
 * already; a waiting step where the text holds a later step on the same value, of its seat, of
 * another colleague or of this canvas (`own`), stays waiting, undrawn (drawn, it would stand over
 * the newer value every Mate folds after it: a frame that carried it lost, the text holds the
 * next; her own typing held before her Mate heard the colleague's older one). Its end (held, let
 * go) is said as before.
 */
export function heardToDraw(
  heard: ReadonlyArray<OpStep>,
  holds: (step: OpStep) => boolean,
  own: ReadonlyArray<OpStep> = [],
): ReadonlyArray<OpStep> {
  // What the text holds of them as it stands there: a held step a held undo took back keeps nothing.
  const held = [...own, ...heard].filter(holds);
  const stands = standingOf(held);
  const heldLater = held.map((step) => ({
    ...step,
    ops: step.ops.filter((_, at) => stands(step, at)),
  }));
  return heard.filter((step) => !holds(step) && !heldLater.some((one) => standsOver(one, step)));
}

/**
 * The steps a canvas keeps known though nothing else keeps them (`designSession`'s `known`), as a
 * look op is followed back through them: those that set a look, and whether one takes a step back.
 */
export interface KnownSteps {
  /** The known steps that set the look `prop` of the element `id` in `file` to `tokens`. */
  readonly settingOf: (
    file: string,
    id: string,
    prop: string,
    tokens: ReadonlyArray<string>,
  ) => ReadonlyArray<OpStep>;
  /** Whether a known step takes back the step `key` (`stampKey`). */
  readonly takesBack: (key: string) => boolean;
  /** Whether a step this canvas let go set that look to `tokens`: what stood before it is not known here. */
  readonly forgot: (
    file: string,
    id: string,
    prop: string,
    tokens: ReadonlyArray<string>,
  ) => boolean;
}

export const NO_KNOWN: KnownSteps = {
  settingOf: () => [],
  takesBack: () => false,
  forgot: () => false,
};

/**
 * Over a Mate's text T, what is laid: what T lacks, never again what T says. T is right about all
 * it holds; laid over it are the person's steps it does not hold and others' heard steps it does
 * not hold (a heard one that will never be in any text, `gone`, dropped; one that would stand over
 * a later step T holds on the same value waits, `heardToDraw`). A step T holds on a thing that a
 * step it lacks puts in is in no text either (a colleague's words in her new text her Mate has not
 * taken), and is laid with it. An undo of a step T holds is laid as that step's reverse (a redo,
 * the undone step again); a deletion T holds comes back as the thing stood in the last text that
 * held it (`lastHeld`). What follows from steps T holds but does not show (a colleague's words
 * keeping what she took back, his words on her text while it was deleted) comes with the Mate's
 * next text: a colleague's change may show late; nothing of hers is missing, undone or doubled.
 */
export function overText(
  own: ReadonlyArray<OpStep>,
  heard: ReadonlyArray<OpStep>,
  holds: (step: OpStep) => boolean,
  gone: (step: OpStep) => boolean,
  /** A step by its stamp: hers her undo and redo entries name, and others' heard. */
  stepOf: (stamp: StepStamp) => OpStep | undefined,
  /** T as it stands, its elements by their ids: what of a reversed step still stands there. */
  text: IdText | null,
  /** The person's steps at hand, taken ones too: her work that keeps a thing another takes back. */
  mine: ReadonlyArray<OpStep>,
  /** What her waiting undos bring back under T (`broughtBack`). */
  brought: ReadonlyArray<BroughtThing> = [],
  /**
   * Steps T holds that this canvas no longer has for any other reason (hers no undo entry names
   * any more, others' heard and let go), kept while an older entry on her stacks may still ask
   * for them: only what a value is followed back through (`backTo`).
   */
  known: KnownSteps = NO_KNOWN,
): ReadonlyArray<OpStep> {
  const waiting = heard.filter((step) => !gone(step));
  // What T lacks: its steps it does not hold, and what rests on a thing one of those puts in.
  const out = new Set([...own, ...waiting].filter((step) => !holds(step)).map(stampKey));
  // A thing brought back under T stands as its last text had it, with every step at hand on it
  // that text did not hold laid over it, in the fold's order, whether T holds it or not: T shows
  // none of them (hers on it before her deletion, a colleague's on it since). Not the deletion
  // taken back, nor an undo or redo of it: bringing it back is the restore's.
  const ofDeletion = (step: OpStep, by: string, seen = new Set<string>()): boolean => {
    const key = stampKey(step);
    if (key === by) return true;
    if (seen.has(key)) return false;
    seen.add(key);
    return undoneBy(step).some((stamp) => {
      const undone = stepOf(stamp);
      return stampKey(stamp) === by || (undone !== undefined && ofDeletion(undone, by, seen));
    });
  };
  for (const thing of brought) {
    if (thing.holds === undefined) continue;
    const ids = new Set(thing.ids);
    const on = (step: OpStep | undefined): boolean =>
      step !== undefined && worksOn(step).some((id) => ids.has(id));
    for (const step of [...own, ...mine, ...waiting])
      if (
        !ofDeletion(step, thing.by) &&
        !holdsStep(thing.holds, step.seat, step.clock) &&
        (on(step) || undoneBy(step).some((stamp) => on(stepOf(stamp))))
      )
        out.add(stampKey(step));
  }
  const makerOf = (id: string) => (id.startsWith("s:") ? id.slice(2, id.lastIndexOf(":")) : "");
  const makers = new Set(
    [...own, ...waiting]
      .filter((step) => out.has(stampKey(step)) && step.ops.some((op) => op.op === "insert"))
      .map(stampKey),
  );
  // Her taken steps T holds, so on a thing it lacks too (his box in her card, held by his Mate).
  const ownKeys = new Set(own.map(stampKey));
  const taken = [...new Map(mine.map((step) => [stampKey(step), step] as const)).values()].filter(
    (step) => !ownKeys.has(stampKey(step)) && holds(step),
  );
  for (let grew = true; grew;) {
    grew = false;
    for (const step of [...own, ...taken, ...waiting])
      if (
        !out.has(stampKey(step)) &&
        (worksOn(step).some((id) => makers.has(makerOf(id))) ||
          step.ops.some((op) => op.op === "undo" && out.has(stampKey(op.of))))
      ) {
        out.add(stampKey(step));
        if (step.ops.some((op) => op.op === "insert")) makers.add(stampKey(step));
        grew = true;
      }
  }
  const inText = (step: OpStep) => !out.has(stampKey(step));
  // What of a value T holds still stands as the step set it: another's later change of it stands.
  let read: { readonly tree: ScreenTree; readonly at: ReadonlyMap<string, NodeId> } | undefined;
  const nodeOf = (id: string) => {
    if (text === null) return undefined;
    read ??= (() => {
      const tree = readScreen(text.text);
      const order = elementOrder(tree);
      return {
        tree,
        at: new Map([...text.ids].map(([place, one]) => [one, order[place]!] as const)),
      };
    })();
    const node = read.at.get(id);
    return node === undefined ? undefined : read.tree.nodes.get(node);
  };
  // Each value as the undos laid so far leave it: one undo takes back a whole run of steps on it.
  const standing = new Map<string, { classes: Set<string>; attrs: Map<string, string | null> }>();
  const valuesOf = (id: string) => {
    let values = standing.get(id);
    if (values === undefined) {
      const node = nodeOf(id);
      if (node === undefined) return undefined;
      values = {
        classes: new Set((node.attributes.get("class") ?? "").split(/\s+/u)),
        attrs: new Map(),
      };
      for (const [name, value] of node.attributes) values.attrs.set(name, value);
      standing.set(id, values);
    }
    return values;
  };
  /** Whether T still has the value as the step set it, and if so, it is set back. */
  const stillSet = (op: Op): boolean => {
    if (!("id" in op) || typeof op.id !== "string") return true;
    const values = valuesOf(op.id);
    if (values === undefined) return true;
    switch (op.op) {
      case "style": {
        if (!op.add.every((token) => token.startsWith("style:") || values.classes.has(token)))
          return false;
        for (const token of op.add) values.classes.delete(token);
        for (const token of op.drop) values.classes.add(token);
        return true;
      }
      case "class":
        if (values.classes.has(op.name) !== op.to) return false;
        if (op.to) values.classes.delete(op.name);
        else values.classes.add(op.name);
        return true;
      case "attr":
        if ((values.attrs.get(op.name) ?? null) !== op.to) return false;
        values.attrs.set(op.name, op.from);
        return true;
      default:
        return true;
    }
  };
  // The steps at hand, and which T holds as taken back.
  // Whether T holds a step, asked once a fold: a long day's holds are long to read.
  const heldBy = new Map<string, boolean>();
  const heldOnce = (key: string, step: OpStep) => {
    let held = heldBy.get(key);
    if (held === undefined) heldBy.set(key, (held = holds(step)));
    return held;
  };
  // Read only where a look op is followed back (an undo T holds the step of), once a fold.
  let followed:
    | { readonly atHand: ReadonlyArray<OpStep>; readonly takenBackInT: ReadonlySet<string> }
    | undefined;
  const following = () => {
    if (followed !== undefined) return followed;
    const atHand = [
      ...new Map([...own, ...mine, ...heard].map((one) => [stampKey(one), one] as const)).values(),
    ];
    followed = {
      atHand,
      takenBackInT: new Set(atHand.filter(holds).flatMap((one) => undoneBy(one).map(stampKey))),
    };
    return followed;
  };
  /**
   * What a look op set its value back from, as T leaves it without the step: where that was a
   * step's value at hand that T holds as taken back, what that step set it from, and so on. Null
   * where the value it ends on was set by a step this canvas let go and no step at hand that T
   * holds still sets it: what stood before is not known here, and no older value is guessed.
   */
  const backTo = (step: OpStep, op: Extract<Op, { op: "style" }>): ReadonlyArray<string> | null => {
    let tokens = op.drop;
    const seen = new Set<string>([stampKey(step)]);
    const { atHand, takenBackInT } = following();
    // An earlier step T holds as taken back that set the value to `tokens`: at hand, or known by it.
    const setter = (from: ReadonlyArray<OpStep>) =>
      from.find((one) => {
        const key = stampKey(one);
        return (
          !seen.has(key) &&
          (takenBackInT.has(key) || known.takesBack(key)) &&
          later(step, one) &&
          heldOnce(key, one)
        );
      });
    for (;;) {
      const sets = (one: OpStep) =>
        one.ops.find(
          (its): its is Extract<Op, { op: "style" }> =>
            its.op === "style" &&
            its.id === op.id &&
            its.prop === op.prop &&
            its.add.length === tokens.length &&
            its.add.every((token) => tokens.includes(token)),
        );
      const one =
        setter(atHand.filter((at) => sets(at) !== undefined)) ??
        setter(known.settingOf(step.file, op.id, op.prop, tokens));
      if (one === undefined) {
        const stands = atHand.some(
          (at) =>
            sets(at) !== undefined && !takenBackInT.has(stampKey(at)) && heldOnce(stampKey(at), at),
        );
        return stands || !known.forgot(step.file, op.id, op.prop, tokens) ? tokens : null;
      }
      seen.add(stampKey(one));
      tokens = sets(one)!.drop;
    }
  };
  /** A step T holds, the other way round: what its undo lays over T. */
  const reverse = (step: OpStep, keep: ReadonlyArray<number> = []): ReadonlyArray<Op> =>
    step.ops.flatMap((one, at): ReadonlyArray<Op> => {
      const drop = one.op === "style" ? backTo(step, one) : [];
      // What the look stood on before is not known here: the text's value shows until the Mate holds the undo.
      if (drop === null) return [];
      const op = one.op === "style" ? { ...one, drop } : one;
      if (keep.includes(at) || !stillSet(op)) return [];
      switch (op.op) {
        case "style":
          return [{ ...op, to: op.from, from: op.to, add: op.drop, drop: op.add }];
        case "class":
        case "attr":
        case "text":
        case "runs":
        case "token":
        case "entry":
        case "whole":
        case "outer":
        case "head":
          return [{ ...op, to: op.from, from: op.to } as Op];
        case "move":
          return [
            {
              ...op,
              parent: op.from.parent,
              after: op.from.after,
              from: { parent: op.parent, after: op.after },
            },
          ];
        case "insert":
          // Another seat's later work in it keeps it, as every Mate keeps it (`heldOf`): hers at
          // hand, or one T lacks.
          if (
            [...mine, ...own, ...waiting.filter((other) => !holds(other))].some(
              (other) =>
                other.seat !== step.seat &&
                later(other, step) &&
                worksOn(other).some((id) => insertedIds(op).includes(id)),
            )
          )
            return [];
          return [
            {
              op: "delete",
              id: op.id,
              was: op.html,
              ids: [...insertedIds(op)],
              parent: op.parent,
              after: op.after,
            },
          ];
        case "restore":
          return [{ ...op, op: "delete" }];
        case "delete":
          // Brought back under the text before anything is laid (`broughtBack`).
          return [];
        case "make":
          // Another seat's later work in the page keeps it, as for a thing put in.
          if (
            [...mine, ...own, ...waiting.filter((other) => !holds(other))].some(
              (other) =>
                other.seat !== step.seat &&
                later(other, step) &&
                other.file === op.file &&
                other.ops.some(keepsAPage),
            )
          )
            return [];
          return [
            {
              op: "drop",
              file: op.file,
              was: text?.text ?? op.text,
              ...(text === null ? {} : { ids: [...text.ids.values()] }),
            },
          ];
        case "drop":
          // Brought back under the text, as the last text that held it (`broughtBack`).
          return [];
        case "undo": {
          // A redo: the step it took back, again, but what it kept; a page it makes again is
          // brought back under the text (`broughtBack`), with the ids it had.
          const undone = stepOf(op.of);
          return undone === undefined
            ? []
            : undone.ops.filter(
                (one, place) => !(op.keep ?? []).includes(place) && one.op !== "make",
              );
        }
      }
    });
  // What each undo laid as a reverse found standing, by its stamp: an undo of that undo (her redo,
  // which takes the reverse back) leaves those values standing as they were again.
  const foundBy = new Map<string, Map<string, ReturnType<typeof valuesOf>>>();
  const copy = (values: ReturnType<typeof valuesOf>) =>
    values && { classes: new Set(values.classes), attrs: new Map(values.attrs) };
  const laid = (step: OpStep): ReadonlyArray<OpStep> => {
    const ops = step.ops.flatMap((op): ReadonlyArray<Op> => {
      if (op.op !== "undo") return [op];
      const undone = stepOf(op.of);
      if (undone === undefined) return [];
      if (inText(undone)) {
        const found = new Map<string, ReturnType<typeof valuesOf>>();
        for (const one of undone.ops)
          if ("id" in one && typeof one.id === "string") found.set(one.id, copy(valuesOf(one.id)));
        foundBy.set(stampKey(step), found);
        return reverse(undone, op.keep);
      }
      const was = foundBy.get(stampKey(undone));
      if (was !== undefined)
        for (const [id, values] of was)
          if (values === undefined) standing.delete(id);
          else standing.set(id, copy(values)!);
      // An undo of a step T lacks stays an undo: the two are folded, or go, together.
      return [op];
    });
    return ops.length === 0 ? [] : [{ ...step, ops }];
  };
  // In stamp order, as every Mate folds them: his box in her card comes after her card.
  return [
    ...[...own, ...taken].filter((step) => !inText(step)),
    ...heardToDraw(waiting, inText, [...own, ...taken]),
  ]
    .toSorted((a, b) => (later(a, b) ? 1 : later(b, a) ? -1 : 0))
    .flatMap(laid);
}

/** A thing her waiting undo brings back: its ids, what its last text held, and the deletion taken back. */
export type BroughtThing = {
  readonly ids: ReadonlyArray<string>;
  readonly holds: DesignText["holds"];
  readonly by: string;
};

/**
 * A thing as the last text that held it had it: its html and the ids of it and what is in it, and
 * the steps that text held (`holds`; absent from an older Mate).
 */
export type LastHeld = {
  readonly html: string;
  readonly ids: ReadonlyArray<string>;
  readonly holds?: DesignText["holds"];
};

/**
 * What the person's waiting undos bring back that T took away, as it stood in the last text that
 * held it (`lastHeld`, by its id, a page by its file): a thing a held deletion took, a page a held
 * drop took or a held undo of its making (her redo). Put under T before anything is laid over it
 * (`overText`), so the steps on it are laid as over a thing that stands; `things`, each thing
 * brought back with what its text held, so that every step at hand on it that text lacked is laid
 * over it too, whether T holds it or not. None where a waiting redo takes the undo back.
 */
export function broughtBack(
  file: string,
  own: ReadonlyArray<OpStep>,
  holds: (step: OpStep) => boolean,
  stepOf: (stamp: StepStamp) => OpStep | undefined,
  lastHeld: (id: string) => LastHeld | undefined,
): {
  readonly page: LastHeld | undefined;
  readonly restores: ReadonlyArray<OpStep>;
  readonly things: ReadonlyArray<BroughtThing>;
} {
  const waiting = own.filter((step) => step.file === file && !holds(step));
  const redone = new Set(waiting.flatMap(undoneBy).map(stampKey));
  let page: LastHeld | undefined;
  const things: Array<BroughtThing> = [];
  const restores = waiting.flatMap((step) => {
    if (redone.has(stampKey(step))) return [];
    const ops = step.ops.flatMap((op): ReadonlyArray<Op> => {
      const undone = op.op === "undo" ? stepOf(op.of) : undefined;
      if (op.op !== "undo" || undone === undefined || !holds(undone)) return [];
      return undone.ops.flatMap((one, at): ReadonlyArray<Op> => {
        if ((op.keep ?? []).includes(at)) return [];
        const makes = one.op === "undo" && stepOf(one.of)?.ops.some((its) => its.op === "make");
        if (one.op === "drop" || makes === true) page = lastHeld(file) ?? page;
        const was = one.op === "delete" ? lastHeld(one.id) : undefined;
        if (was === undefined || one.op !== "delete") return [];
        things.push({ ids: was.ids, holds: was.holds, by: stampKey(undone) });
        return [{ ...one, op: "restore", was: was.html, ids: [...was.ids] }];
      });
    });
    return ops.length === 0 ? [] : [{ ...step, ops }];
  });
  return { page, restores, things };
}

/** T with what her waiting undos bring back put under it (`broughtBack`): where T lacks the page, that page. */
export function underText(
  file: string,
  text: IdText | null,
  back: ReturnType<typeof broughtBack>,
): IdText | null {
  const base =
    text ??
    (back.page === undefined
      ? null
      : { text: back.page.html, ids: new Map(back.page.ids.map((id, at) => [at, id] as const)) });
  return back.restores.length === 0 || base === null
    ? base
    : (foldFile(file, base, back.restores) ?? base);
}

const valuesOf = (step: OpStep) =>
  new Set(
    step.ops.flatMap((op) => {
      const key = valueKeyOf(op);
      return key === null ? [] : [key];
    }),
  );
/** Whether `step` is a later step on one of `waiting`'s values, whoever's: it keeps it undrawn. */
const standsOver = (step: OpStep, waiting: OpStep) =>
  later(step, waiting) && [...valuesOf(step)].some((key) => valuesOf(waiting).has(key));

/**
 * When a heard step goes from the hand (`HEARD_MS` after its Mate knew it, or after its seat
 * left, whichever first): one the Mate knows stays while an earlier step on the same value still
 * waits, as it is what keeps that one undrawn (`heardToDraw`); its seat leaving still
 * takes it.
 */
export function heardGoesAt(
  one: { readonly step: OpStep; readonly known: number | null },
  heard: ReadonlyArray<{ readonly step: OpStep; readonly known: number | null }>,
  seatLeft: number | undefined,
  while_: number,
): number {
  const keeps =
    one.known !== null &&
    heard.some((other) => other.known === null && standsOver(one.step, other.step));
  return Math.min(keeps ? Infinity : (one.known ?? Infinity), seatLeft ?? Infinity) + while_;
}

/**
 * Of a text of the Mate's and the next, the things the next no longer holds, as the first held
 * them (`lastHeld`): each one's own html and its ids and those of what is in it.
 */
export function thingsLetGo(
  was: { readonly text: string; readonly ids: ReadonlyArray<string> },
  now: ReadonlyArray<string>,
): ReadonlyMap<string, { readonly html: string; readonly ids: ReadonlyArray<string> }> {
  const stays = new Set(now);
  if (was.ids.every((id) => stays.has(id))) return new Map();
  const tree = readScreen(was.text);
  const order = elementOrder(tree).flatMap((node) => {
    const one = tree.nodes.get(node);
    return one === undefined ? [] : [one];
  });
  const gone = new Map<string, { html: string; ids: ReadonlyArray<string> }>();
  order.forEach((node, at) => {
    const id = was.ids[at];
    if (id === undefined || stays.has(id)) return;
    const [from, to] = node.range;
    const inside = order.flatMap((other, place) =>
      other.range[0] >= from && other.range[1] <= to ? [was.ids[place] ?? ""] : [],
    );
    gone.set(id, { html: was.text.slice(from, to), ids: inside.filter((one) => one !== "") });
  });
  return gone;
}

/** A file as shown here: the Mate's (null: none) with `steps` put on it by every Mate's rules. */
export function foldFile(
  file: string,
  base: IdText | null,
  steps: ReadonlyArray<OpStep>,
): IdText | null {
  if (steps.length === 0) return base;
  return fileNow(file, base, steps).file;
}

/**
 * The newer page with the lines `lines` (by id) as the older shows them: each line where both hold
 * it, its whole element and what it holds, ids and all. Pure.
 */
export function linesFrom(newer: IdText, older: IdText, lines: ReadonlySet<string>): IdText {
  const [newTree, oldTree] = [readScreen(newer.text), readScreen(older.text)];
  const [newOrder, oldOrder] = [elementOrder(newTree), elementOrder(oldTree)];
  const [oldIds] = [[...older.ids.values()]];
  let ids = [...newer.ids.values()];
  let text = newer.text;
  /** How many elements an element's own subtree holds, itself counted, from its place `at`. */
  const size = (tree: ScreenTree, order: ReadonlyArray<NodeId>, at: number) => {
    const end = tree.nodes.get(order[at]!)!.range[1];
    const after = order.slice(at + 1).findIndex((node) => tree.nodes.get(node)!.range[0] >= end);
    return after < 0 ? order.length - at : after + 1;
  };
  const spans = [...lines]
    .flatMap((id) => {
      const [at, was] = [ids.indexOf(id), oldIds.indexOf(id)];
      return at < 0 || was < 0 || at >= newOrder.length || was >= oldOrder.length
        ? []
        : [{ at, was, range: newTree.nodes.get(newOrder[at]!)!.range }];
    })
    // The last first, so the places of those before stand; one inside another goes with it.
    .toSorted((a, b) => b.range[0] - a.range[0])
    .filter((one, _, all) =>
      all.every(
        (other) =>
          other === one || !(other.range[0] <= one.range[0] && one.range[1] <= other.range[1]),
      ),
    );
  for (const { at, was, range } of spans) {
    const own = oldTree.nodes.get(oldOrder[was]!)!.range;
    text = text.slice(0, range[0]) + older.text.slice(own[0], own[1]) + text.slice(range[1]);
    ids = [
      ...ids.slice(0, at),
      ...oldIds.slice(was, was + size(oldTree, oldOrder, was)),
      ...ids.slice(at + size(newTree, newOrder, at)),
    ];
  }
  return { text, ids: new Map(ids.map((id, at) => [at, id] as const)) };
}

/** Whether a step only sets values: the elements and their ids stand as they were. */
export const setsValuesOnly = (ops: ReadonlyArray<Op>): boolean =>
  ops.every(
    (op) =>
      op.op === "style" ||
      op.op === "class" ||
      op.op === "attr" ||
      op.op === "head" ||
      // What stands outside the elements (the head, a style or comment in the body): no element moves.
      op.op === "outer" ||
      op.op === "token" ||
      op.op === "entry",
  );

/** A step of the person's the Mate has not taken yet: shown over what it shows, and sent. */
export interface PendingStep {
  readonly step: OpStep;
  /** The undo entry it made: a write that fails takes it back too. */
  readonly change?: number;
  /** The run or typing it is one of: the next edit of it joins it while it is not sent. */
  readonly run?: string;
  /**
   * The Mate's page it was made on: the run joins it only while nothing else was heard of that
   * page since, so a press after another's change is a step after theirs.
   */
  readonly on?: DesignText | undefined;
}

/**
 * One run of the same act on the same things (an arrow held, a value scrubbed, words typed) as
 * one step while it is not sent: the later op on a value takes the place of the earlier, which
 * keeps what stood before it (`from`).
 */
export function runOn(
  earlier: ReadonlyArray<Op>,
  later: ReadonlyArray<Op>,
): ReadonlyArray<Op> | null {
  // One value by the fold's own key: a look at a width of its own is a value of its own.
  const keyOf = (op: Op) =>
    op.op === "style" || op.op === "text" || op.op === "runs" ? valueKeyOf(op) : null;
  const keys = later.map(keyOf);
  if (keys.some((key) => key === null)) return null;
  const firstOf = new Map<string, Op>();
  const lastOf = new Map<string, Op>();
  for (const op of earlier) {
    const key = keyOf(op);
    if (key === null) return null;
    if (!firstOf.has(key)) firstOf.set(key, op);
    lastOf.set(key, op);
  }
  // One run only where each press stands on what the one before it wrote: a value another's step
  // brought in between (heard over the room, the Mate's text under the run unchanged) makes the
  // press a step of its own, stamped after, and the fold orders them.
  const standsOn = (op: Op, before: Op) =>
    op.op === "style" && before.op === "style"
      ? before.add.every((token) => op.drop.includes(token) || op.add.includes(token))
      : !("from" in op) ||
        !("to" in before) ||
        JSON.stringify(op.from) === JSON.stringify((before as { readonly to: unknown }).to);
  if (later.some((op, at) => lastOf.has(keys[at]!) && !standsOn(op, lastOf.get(keys[at]!)!)))
    return null;
  const merged = later.map((op, at) => {
    const was = firstOf.get(keys[at]!);
    if (was === undefined) return op;
    // What both say one after the other: what stood before the run is taken away, what it ends
    // on is written; a token of a press in between, which no Mate ever held, is neither.
    if (op.op === "style" && was.op === "style") {
      const drop = [...was.drop, ...op.drop.filter((token) => !was.add.includes(token))];
      const add = [...op.add, ...was.add.filter((token) => !op.drop.includes(token))];
      // A class in both: the run ends where it began, and leaves the file as it was. An inline
      // declaration in both is a value changed in place (its value is `to`), unless it is back.
      const back = (token: string) =>
        add.includes(token) &&
        drop.includes(token) &&
        (!token.startsWith("style:") || op.to === was.from);
      return {
        ...op,
        from: was.from,
        add: [...new Set(add.filter((token) => !back(token)))],
        drop: [...new Set(drop.filter((token) => !back(token)))],
      };
    }
    return { ...op, from: (was as { readonly from: unknown }).from } as Op;
  });
  const replaced = new Set(keys);
  return [...earlier.filter((op) => !replaced.has(keyOf(op)!)), ...merged];
}

/**
 * The waiting step with the next edit of its run in it, one value; null where the edit is a step of
 * its own. `act`: the act on the undo stack the edit goes on with, "new" where it begins one (a step
 * in two acts would be taken back whole with either), "none" where it is no act of anybody's.
 */
export function joinedStep(
  waiting: PendingStep | undefined,
  edit: Required<Pick<PendingStep, "step" | "run">> &
    Pick<PendingStep, "on"> & { readonly act: number | "new" | "none" },
  sent: { readonly has: (stamp: string) => boolean },
): OpStep | null {
  if (waiting === undefined) return null;
  // Others may stand on it or after it by now: the next edit is later than theirs.
  const passed = waiting.on !== edit.on || sent.has(stampKey(waiting.step));
  if (
    passed ||
    waiting.run !== edit.run ||
    (edit.act !== "none" && waiting.change !== edit.act) ||
    waiting.step.file !== edit.step.file
  )
    return null;
  const ops = runOn(waiting.step.ops, edit.step.ops);
  return ops === null ? null : { ...waiting.step, ops };
}

/**
 * Elements of one text found in the next by their ids, never by likeness: what is selected stays
 * on the same element whatever moved around it. An element inside an instance keeps its place in
 * it (`n4/2`); one that is gone has no answer. Null where either text has no ids: follow by likeness.
 */
export function followByIds(
  was: { readonly tree: ScreenTree; readonly ids: ReadonlyArray<string> | undefined },
  now: { readonly tree: ScreenTree; readonly ids: ReadonlyArray<string> | undefined },
  nodes: ReadonlyArray<NodeId>,
): ReadonlyMap<NodeId, NodeId> | null {
  if (was.ids === undefined || now.ids === undefined) return null;
  // Ids that do not name every element of their text (a text read before its ids were known)
  // name none: an element would be followed by its place, onto another.
  const [before, after] = [elementOrder(was.tree), elementOrder(now.tree)];
  if (before.length !== was.ids.length || after.length !== now.ids.length) return null;
  // The same elements in the same order (a look changed): each stands where it stood.
  if (was.ids.length === now.ids.length && was.ids.every((id, at) => now.ids![at] === id))
    return new Map(
      nodes.flatMap((node) => (now.tree.nodes.has(node.split("/")[0]!) ? [[node, node]] : [])),
    );
  const followed = new Map<NodeId, NodeId>();
  for (const node of nodes) {
    const [own, ...inside] = node.split("/");
    const at = own === was.tree.body ? -1 : before.indexOf(own!);
    const there =
      own === was.tree.body
        ? now.tree.body
        : at < 0
          ? undefined
          : after[now.ids.indexOf(was.ids[at]!)];
    if (there !== undefined) followed.set(node, [there, ...inside].join("/"));
  }
  return followed;
}

/**
 * Elements of one text found in the next: by their ids, where both texts have them, so a hand, a
 * box or a choice stays on the very element whatever moved, went or came beside it; by likeness
 * only where a text has none.
 */
export const followAcross = (
  was: { readonly tree: ScreenTree; readonly ids: ReadonlyArray<string> | undefined },
  now: { readonly tree: ScreenTree; readonly ids: ReadonlyArray<string> | undefined },
  nodes: ReadonlyArray<NodeId>,
): ReadonlyMap<NodeId, NodeId> =>
  followByIds(was, now, nodes) ?? followNodes(was.tree, now.tree, nodes);
