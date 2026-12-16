/**
 * A Mate's changes as a design state or a case hands them in, from what HQ would say of them:
 * joined by the same rule the work door's `workReading` reads them by.
 *
 * @module data/projections/work/__fixtures__/handedWork
 */
import type { HqChange } from "@t3tools/shared/hqChanges";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import { changeWorkKey } from "@t3tools/shared/hqWork";

import type { ChangePlacement } from "../../../../zerops/changeStatus.ts";
import type { ReleaseEndedEvent } from "../../../../zerops/projectFlow.ts";
import { changeFolds } from "../../../../zerops/work/changeFold.ts";
import type { ProcessMate } from "../../../../zerops/work/processSteps.ts";
import type { WorkNextRelease } from "../../../../zerops/work/workCard.ts";
import { draftMarkOf } from "../draftMark.ts";
import type { DraftMark, WorkReading } from "../index.ts";
import { setupChangeOf, workChangesOf } from "../workReading.ts";

/** What HQ says of a Mate's changes in a state: its navigation rows, its detail and its releases. */
export interface HandedWork {
  readonly rows: ReadonlyArray<HqNavigationChange>;
  readonly ended?: ReadonlyArray<HqChange> | undefined;
  readonly release?: WorkNextRelease["release"];
  readonly releasesEnded?: ReadonlyArray<ReleaseEndedEvent>;
  readonly placement?: ChangePlacement;
  readonly mate: ProcessMate;
  readonly userId?: string;
  /** Who the records name, by user id, as every surface calls them. */
  readonly people?: Readonly<Record<string, string>>;
}

/** The reading of every change the state's records list, each once, as a run asks for it once. */
export function handedReading(work: HandedWork): WorkReading {
  const listed = [...new Set([...work.rows, ...(work.ended ?? [])].map(({ number }) => number))];
  const open = new Set(work.rows.map(({ number }) => number));
  // Folds as `appChangeFolds` reads them: navigation's open records, the detail's settled ones.
  const folds = changeFolds([
    ...work.rows,
    ...(work.ended ?? []).filter(({ number }) => !open.has(number)),
  ]);
  return {
    changes: workChangesOf(listed, {
      rows: work.rows,
      ended: work.ended,
      nextRelease: { release: work.release },
      releasesEnded: () => work.releasesEnded ?? [],
    }).map((change) => {
      const fold = folds[change.number];
      return fold === undefined ? change : { ...change, fold };
    }),
    setup: setupChangeOf(work.rows),
    placement: work.placement ?? {},
    mate: work.mate,
    userId: work.userId,
    people: work.people ?? {},
    pictures: {},
  };
}

/** Each listed change's card mark, by Work key, as the work door's `draftMarks` reads them. */
export function handedMarks(work: HandedWork): Readonly<Record<string, DraftMark>> {
  const reading = handedReading(work);
  return Object.fromEntries(
    reading.changes.flatMap((change) => {
      const mark = draftMarkOf(reading, change.number);
      return mark === undefined ? [] : [[changeWorkKey(change.number), mark]];
    }),
  );
}
