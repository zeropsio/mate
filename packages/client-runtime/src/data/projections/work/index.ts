/**
 * A work's door: the one module a surface imports for an answer about one piece of work (a task or
 * a change) or an application's open work. Each export answers one question by its key and reads
 * its own inputs; what it is made of stays in this directory.
 *
 * @module data/projections/work
 */
import type { Projection } from "../../store.ts";
import { appWork, type AppWorkRow } from "../appWork.ts";
import { sameValue } from "../equal.ts";

/** One Mate of an application. */
export interface MateWorkKey {
  readonly orgId: string;
  readonly appId: string;
  readonly mateProjectId: string;
}

/**
 * `mate.openWork` · HQ's `app-work` lists · the open Work HQ lists for one Mate, In progress and
 * In review, by Work key; `undefined` while HQ's Work is unread. A Draft another Draft holds is in
 * no list: it moves with its holder.
 */
export const mateOpenWork: Projection<MateWorkKey, ReadonlyMap<string, AppWorkRow> | undefined> = {
  name: "mateOpenWork",
  keyOf: ({ orgId, appId, mateProjectId }) => JSON.stringify([orgId, appId, mateProjectId]),
  derive: (read, { orgId, appId, mateProjectId }) => {
    const work = appWork.derive(read, { orgId, appId });
    const phases = work.answer?.phases;
    if (phases === undefined) return undefined;
    return new Map(
      [...phases.making, ...phases.checked].flatMap((key) => {
        const row = work.rows.get(key);
        return row?.mate === mateProjectId ? [[key, row] as const] : [];
      }),
    );
  },
  equals: (before, after) =>
    before === after ||
    (before !== undefined &&
      after !== undefined &&
      before.size === after.size &&
      [...before].every(([key, row]) => sameValue(row, after.get(key)))),
};
