/**
 * Another Mate's hands on this canvas, as that Mate tells them to the design's room (`ToldHand`,
 * through HQ): which of its writers draws, on which page, what it does, until it ends or its
 * Mate's link does. Its own Mate is the one owner of who of it draws where; this canvas only names
 * them as the Mate's own canvas does (`handNameIn`), in the Mate's face and a colour of its own.
 * No Stop: only its own Mate stops it. Pure.
 */
import { handNameIn } from "@t3tools/client-runtime/zerops/designHands";
import { MATE_TINT_IDS } from "@t3tools/shared/brand";
import type { ToldHand } from "@t3tools/shared/design/toldHands";
import { readMateFace } from "@t3tools/shared/mateFaces";

import type { DesignHand } from "../source";

/** Another Mate drawing in the design: its project, how it is called and its face, its hands. */
export interface MateHandsHere {
  readonly mate: string;
  readonly name: string;
  /** Its face, as `MateFace` takes it. */
  readonly face: string;
  readonly hands: ReadonlyArray<ToldHand>;
}

/**
 * The hands of the other Mates drawing here, each named by what it does: a subagent by its task
 * (its page where the task names this design's page), the Mate or a crewmate by its name. A hand
 * keeps the colour it came with (`was`); a new subagent takes the first the palette has free, from
 * its far end (this Mate's own subagents take theirs from its start), never its Mate's own. A hand
 * on a page this canvas does not hold stands on none.
 */
export function matesHands(input: {
  readonly told: ReadonlyArray<MateHandsHere>;
  readonly path: string;
  readonly onCanvas: (screen: string) => boolean;
  /** Their hands as they stood: a hand keeps its colour. */
  readonly was: ReadonlyArray<DesignHand>;
  /** The colours this Mate's own hands wear. */
  readonly worn: ReadonlyArray<string>;
}): ReadonlyArray<DesignHand> {
  const taken = new Set(input.worn.map((face) => readMateFace(face)?.tint));
  const hands: Array<DesignHand> = [];
  for (const mate of input.told) {
    const own = readMateFace(mate.face)?.tint;
    const free = MATE_TINT_IDS.toReversed().filter((tint) => tint !== own);
    for (const told of mate.hands) {
      const id = `mate:${mate.mate}\u0000${told.id}`;
      const whose = told.crewmate ?? mate.name;
      const kept = input.was.find((hand) => hand.id === id)?.face;
      const face = !told.helper
        ? told.crewmate === null
          ? mate.face
          : (kept ?? free.find((tint) => !taken.has(tint)) ?? MATE_TINT_IDS[0])
        : (kept ??
          free.find((tint) => !taken.has(tint)) ??
          free[hands.length % free.length] ??
          MATE_TINT_IDS[0]);
      taken.add(readMateFace(face)?.tint);
      hands.push({
        id,
        name: !told.helper
          ? whose
          : told.task === null
            ? `${whose}'s subagent`
            : handNameIn(told.task, input.path),
        face,
        screen: told.screen !== null && input.onCanvas(told.screen) ? told.screen : null,
        looking: told.looking,
        words: told.helper ? told.task : null,
        by: told.helper ? "subagent" : told.crewmate === null ? "mate" : "crewmate",
        of: told.helper ? whose : null,
        ...(told.helper ? { ofFace: mate.face } : {}),
        copy: told.copy,
        writing: told.writing,
        ...(told.step === undefined ? {} : { step: told.step }),
        waiting: told.waiting,
        conversation: id,
        alone: null,
        mate: mate.mate,
      });
    }
  }
  return hands;
}
