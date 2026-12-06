import * as Schema from "effect/Schema";

import { HqChangeStanding } from "./hqChanges.ts";
import { HqWorkAsk, HqWorkStands, HqWorkState } from "./hqWorkVerdict.ts";

export { HqWorkAsk, HqWorkAskKind, HqWorkState, HqWorkVerdict } from "./hqWorkVerdict.ts";

const Keys = Schema.Array(Schema.String);
const WorkActivity = Schema.Array(Schema.Literals(["preview", "stage", "release"]));
const WorkFailures = Schema.Array(Schema.Literals(["preview", "stage", "release", "task"]));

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
  holder: Schema.NullOr(Schema.Struct({ kind: Schema.String, id: Schema.String })),
  mate: Schema.optionalKey(Schema.NullOr(Schema.String)),
  conversations: Keys,
  busy: WorkActivity,
  failed: WorkFailures,
  stands: Schema.NullOr(HqWorkStands),
});
export type HqWorkRow = typeof HqWorkRow.Type;

const LiveRelease = Schema.Struct({ tag: Schema.String, at: Schema.NullOr(Schema.String) });
const Phases = { making: Keys, checked: Keys, merged: Keys };
export const HqWork = Schema.Struct({
  phases: Schema.Struct({
    ...Phases,
    live: Schema.NullOr(
      Schema.Array(Schema.Struct({ ...LiveRelease.fields, keys: Schema.NullOr(Keys) })),
    ),
  }),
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
  }),
  live: Schema.NullOr(LiveRelease),
});
export type HqWork = typeof HqWork.Type;

/** Without a version, HQ returns the latest release's membership alone. */
export const HqLatestWork = Schema.Struct({
  ...HqWork.fields,
  phases: Schema.Struct({ ...Phases, live: Schema.NullOr(Keys) }),
});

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
