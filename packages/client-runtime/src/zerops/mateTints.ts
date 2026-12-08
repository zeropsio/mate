/**
 * Which colour each Mate wears.
 *
 * A Mate is somebody, and a menu of six of them should read as six people rather than six copies
 * of the logo — so each wears one of the eight tints in `MATE_TINT_IDS` (shared/brand.ts): the one
 * its face as HQ records it names (`mate.face`), picked when it was made. Every screen reads that
 * one record, so a Mate wears one colour everywhere and a new Mate never recolours another. A
 * record whose tint this client does not read wears `UNREAD_TINT`.
 *
 * @module mateTints
 */

import {
  MATE_SHAPE_OF_TINT,
  MATE_TINT_IDS,
  type MateShapeId,
  type MateTintId,
} from "@t3tools/shared/brand";

import { preferredMateTint, readMateFace, type ZeropsMateFace } from "@t3tools/shared/mateFaces";

import type { ZeropsCandidate } from "./candidates.ts";
import { readZeropsMembership } from "./groups.ts";
import { selectMateEnvironments } from "./mateEnvironments.ts";

/** The tint of a Mate whose recorded face names none this client reads. */
const UNREAD_TINT: MateTintId = "slate";

/**
 * `mate.face`: the face HQ records for a Mate (`hq_mate.face`), its tint and its shape, else that
 * tint's own shape.
 */
export function recordedMateFace(face: string | undefined): ZeropsMateFace {
  const read = face === undefined ? undefined : readMateFace(face);
  const tint = read?.tint ?? UNREAD_TINT;
  return { tint, shape: read?.shape ?? MATE_SHAPE_OF_TINT[tint] };
}

/** `mate.tint`: the tint the Mate's face as HQ records it names. */
export function mateTintOf(project: Parameters<typeof readZeropsMembership>[0]): MateTintId {
  return recordedMateFace(project?.hq?.mate?.face).tint;
}

/**
 * The tint a new Mate called `name` is offered first: its own, walking past
 * every tint a Mate on the account already wears, the way a clash always
 * walks. So adding a Mate never recolours another — a name that sorts first
 * would otherwise take a tint it hashes to from a Mate that has worn it all
 * along. Past eight Mates it is the name's own again.
 */
export function newMateTint(candidates: ReadonlyArray<ZeropsCandidate>, name: string): MateTintId {
  const worn = new Set(
    selectMateEnvironments(candidates).flatMap(
      (mate) => readZeropsMembership(mate.project).face?.tint ?? [],
    ),
  );
  const count = MATE_TINT_IDS.length;
  let index = MATE_TINT_IDS.indexOf(preferredMateTint(name));
  if (worn.size < count) {
    while (worn.has(MATE_TINT_IDS[index]!)) index = (index + 1) % count;
  }
  return MATE_TINT_IDS[index]!;
}

/**
 * The shape a Mate wears: the one its person picked (its face in HQ), else its
 * tint's own (`MATE_SHAPE_OF_TINT`) — which is every Mate's shape from before
 * a face could be picked.
 */
export function mateShapeOf(
  project: Parameters<typeof readZeropsMembership>[0],
  tint: MateTintId,
): MateShapeId {
  return readZeropsMembership(project).face?.shape ?? MATE_SHAPE_OF_TINT[tint];
}
