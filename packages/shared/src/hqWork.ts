import * as Schema from "effect/Schema";

import { HqChangeStanding } from "./hqChanges.ts";
import {
  HqWorkActivity,
  HqWorkAsk,
  HqWorkFailures,
  HqWorkHolder,
  HqWorkReach,
  HqWorkStands,
  HqWorkState,
} from "./hqWorkVerdict.ts";

export {
  HqWorkAsk,
  HqWorkAskKind,
  HqWorkReach,
  HqWorkState,
  HqWorkVerdict,
} from "./hqWorkVerdict.ts";

const Keys = Schema.Array(Schema.String);

export const HqWorkRow = Schema.Struct({
  task: Schema.NullOr(Schema.String),
  change: Schema.NullOr(Schema.Struct({ repo: Schema.String, number: Schema.Int })),
  title: Schema.String,
  state: HqWorkState,
  at: Schema.optionalKey(Schema.String),
  standing: Schema.NullOr(HqChangeStanding),
  ask: Schema.NullOr(HqWorkAsk),
  acceptedBy: Schema.optionalKey(Schema.String),
  askedOf: Schema.optionalKey(Schema.String),
  mine: Schema.Boolean,
  holder: HqWorkHolder,
  mate: Schema.optionalKey(Schema.NullOr(Schema.String)),
  conversations: Keys,
  busy: HqWorkActivity,
  failed: HqWorkFailures,
  stands: Schema.NullOr(HqWorkStands),
  reach: Schema.optionalKey(HqWorkReach),
});
export type HqWorkRow = typeof HqWorkRow.Type;

const LiveRelease = Schema.Struct({ tag: Schema.String, at: Schema.NullOr(Schema.String) });
/** The lists the panel draws: open work by phase, and the latest landed release's membership (`live`). */
export const HqWork = Schema.Struct({
  phases: Schema.Struct({ making: Keys, checked: Keys, live: Schema.NullOr(Keys) }),
  notStarted: Keys,
  release: Schema.Struct({
    candidate: Schema.NullOr(Schema.String),
    carries: Schema.NullOr(Keys),
    gate: Schema.Literals(["open", "closed"]),
    reason: Schema.NullOr(
      Schema.Literals([
        "first-setup",
        "outside-production",
        "pending",
        "in-flight",
        "no-group-main",
        "nothing-merged",
        "nothing-new",
        "git-unsettled",
        "git-credential",
      ]),
    ),
    tag: Schema.NullOr(Schema.String),
    inFlight: Schema.NullOr(Schema.String),
    outside: Schema.NullOr(Schema.Int),
    /**
     * Each carried change's needs by Work key: the carried merges before it in its repository's
     * `main`, every other one where Production's parts of it run different commits. A release of
     * chosen changes must take what each needs (G1).
     */
    needs: Schema.optionalKey(Schema.Record(Schema.String, Keys)),
  }),
  live: Schema.NullOr(LiveRelease),
});
export type HqWork = typeof HqWork.Type;

export function changeWorkKey(repo: string, number: number): string {
  return `c:${repo}:${number}`;
}

/** A task's Work key before any Draft of it exists. */
export function taskWorkKey(taskId: string): string {
  return `t:${taskId}`;
}

export function workReference(key: string): Pick<HqWorkRow, "change" | "task"> {
  const change = /^c:(.+):([1-9][0-9]*)$/u.exec(key);
  return {
    change: change === null ? null : { repo: change[1]!, number: Number(change[2]) },
    task: key.startsWith("t:") ? key.slice(2) : null,
  };
}
