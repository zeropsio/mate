import * as Schema from "effect/Schema";

import { HqChangeStanding } from "./hqChanges.ts";
import {
  HqWorkActivity,
  HqWorkAskOrNone,
  HqWorkFailures,
  HqWorkHolder,
  HqWorkReach,
  HqWorkSetup,
  HqWorkStands,
  HqWorkState,
} from "./hqWorkVerdict.ts";

export {
  HqNotCarried,
  HqSettingChange,
  HqWorkAsk,
  HqWorkAskKind,
  HqWorkReach,
  HqWorkSetup,
  HqWorkState,
  HqWorkVerdict,
} from "./hqWorkVerdict.ts";

const Keys = Schema.Array(Schema.String);

export const HqWorkRow = Schema.Struct({
  task: Schema.NullOr(Schema.String),
  change: Schema.NullOr(Schema.Int),
  title: Schema.String,
  state: HqWorkState,
  at: Schema.optionalKey(Schema.String),
  standing: Schema.NullOr(HqChangeStanding),
  ask: HqWorkAskOrNone,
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
  setup: Schema.optionalKey(HqWorkSetup),
});
export type HqWorkRow = typeof HqWorkRow.Type;

/**
 * Why the Board's release gate is closed (HQ's `work.GateReason`): the Work panel's
 * `release.reason`, a release offer's closed `gate.reason` and a release press HQ refuses.
 */
export const HqGateReason = Schema.Literals([
  "first-setup",
  "outside-production",
  "pending",
  "in-flight",
  "no-group-main",
  "nothing-merged",
  "nothing-new",
  "git-unsettled",
  "git-credential",
]);
export type HqGateReason = typeof HqGateReason.Type;

const LiveRelease = Schema.Struct({ tag: Schema.String, at: Schema.NullOr(Schema.String) });
/** The lists the panel draws: open work by phase, and the latest landed release's membership (`live`). */
export const HqWork = Schema.Struct({
  phases: Schema.Struct({ making: Keys, checked: Keys, live: Schema.NullOr(Keys) }),
  notStarted: Keys,
  release: Schema.Struct({
    candidate: Schema.NullOr(Schema.String),
    carries: Schema.NullOr(Keys),
    gate: Schema.Literals(["open", "closed"]),
    reason: Schema.NullOr(HqGateReason),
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

/** A change's Work key: its number alone names it in its application. */
export function changeWorkKey(number: number): string {
  return `c:${number}`;
}

/** A task's Work key before any Draft of it exists. */
export function taskWorkKey(taskId: string): string {
  return `t:${taskId}`;
}

export function workReference(key: string): Pick<HqWorkRow, "change" | "task"> {
  const change = /^c:([1-9][0-9]*)$/u.exec(key);
  return {
    change: change === null ? null : Number(change[1]),
    task: key.startsWith("t:") ? key.slice(2) : null,
  };
}
