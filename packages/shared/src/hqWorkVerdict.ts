import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

export const HqWorkState = Schema.Literals([
  "notStarted",
  "making",
  "checked",
  "merged",
  "live",
  "ended",
]);
export type HqWorkState = typeof HqWorkState.Type;

export const GITHUB_REPAIR_MOVES = [
  "reconnect",
  "disconnect",
  "unarchive",
  "install",
  "accept-installation",
  "resume-installation",
  "check",
] as const;

export const HqWorkAskKind = Schema.Literals([
  "fix",
  "retry",
  "answer",
  "broken-need",
  "approve",
  // A task the reader took whose Mate replied without a change: Mark done is their step.
  "mark-done",
  "accept",
  "accept-merge",
  "merge",
  "review",
  "try-again",
  "rebuild",
  ...GITHUB_REPAIR_MOVES,
  // A task put for a Mate the reader owns, still on the Board: Take is their step.
  "take",
  // Merged work somebody asked the reader to put live: the reader may release, they may not.
  "release",
]);
export const HqWorkAsk = Schema.Struct({ kind: HqWorkAskKind, since: Schema.String });
export type HqWorkAsk = typeof HqWorkAsk.Type;
/**
 * A Work ask as a row or verdict carries it: one of a kind this build does not know reads as none,
 * so a kind HQ adds later never takes the row, the verdict or the list that holds it away.
 */
export const HqWorkAskOrNone = Schema.NullOr(HqWorkAsk).pipe(
  Schema.catchDecoding(() => Effect.succeedSome(null)),
);

export const HqWorkStands = Schema.Struct({
  stage: Schema.Boolean,
  release: Schema.NullOr(Schema.Literals(["carried", "pending", "not-carried"])),
  reason: Schema.NullOr(
    Schema.Literals([
      "outside-candidate",
      "not-production",
      "no-candidate",
      "outside-production",
      "history-unknown",
    ]),
  ),
  liveIn: Schema.NullOr(Schema.String),
});

/**
 * Whether a Work can reach Production, HQ's one answer in every state: `false` with why while the
 * application's production lies outside Mate or Production is not delivered from its repository.
 */
export const HqWorkReach = Schema.Struct({
  production: Schema.Boolean,
  reason: Schema.optionalKey(Schema.Literals(["outside-production", "not-production"])),
});
export type HqWorkReach = typeof HqWorkReach.Type;

/**
 * One setting of a service production runs, as HQ names it (HQ `spec/delivery.md`, settings of a
 * running service): `field` is `profile`, `profileOverrides.<name>`, `verticalAutoscaling.<name>`,
 * `minContainers` or `maxContainers` where a release carries it; `type`, `variables.<KEY>` or any
 * other setup field where it cannot. `from` and `to` are the values, `null` unset. `owed` marks a
 * setting Production's last release could not write, which this one carries again.
 */
export const HqSettingChange = Schema.Struct({
  field: Schema.String,
  from: Schema.Unknown,
  to: Schema.Unknown,
  owed: Schema.optionalKey(Schema.Boolean),
});
export type HqSettingChange = typeof HqSettingChange.Type;

/**
 * Why a release leaves a setting the setup changed as production runs it: a managed service made
 * single-node or highly available (`variant`), moved to another version (`version`), a variable
 * production holds in any case (`held-value`), any other field (`unsupported`), or a setting
 * production runs otherwise than the setup asks where Mate can't tell whether the setup changed it, the
 * setup production last took no longer reading (`unread`).
 */
const NOT_CARRIED_WHYS = ["variant", "version", "held-value", "unsupported", "unread"] as const;

/** A setting the setup changed that a release leaves as production runs it, and why. */
export const HqNotCarried = Schema.Struct({
  service: Schema.String,
  ...HqSettingChange.fields,
  why: Schema.Literals(NOT_CARRIED_WHYS),
});
export type HqNotCarried = typeof HqNotCarried.Type;

/**
 * What a merged setup change does to Production, judged on the tier alone at its landing: the
 * services it adds, which a release creates; the settings it changed that no release changes on a
 * running service, which on the tier alone are only a variant or a version; `untouched` where it
 * leaves the production tier as it was, so Production does not change. Absent from Work where HQ did
 * not judge the change.
 */
export const HqWorkSetup = Schema.Struct({
  adds: Schema.Array(Schema.String),
  uncarried: Schema.Array(
    Schema.Struct({ ...HqNotCarried.fields, why: Schema.Literals(["variant", "version"]) }),
  ),
  untouched: Schema.optionalKey(Schema.Boolean),
});
export type HqWorkSetup = typeof HqWorkSetup.Type;

/** A standing named by its Work key: for Live work, the landed release whose membership brought it. */
const HqWorkKeyStands = Schema.Struct({
  ...HqWorkStands.fields,
  since: Schema.NullOr(Schema.String),
});

/**
 * Where a Merge and put live stands, by HQ's words (mate-hq `spec/live.md`): `step` is
 * `checking`, `merging`, `releasing`, `live` or `stopped`. A stopped one names its `end`, and its
 * `refusal` by code. All three are read as any word, so one HQ adds later leaves the row readable.
 */
export const HqWorkGoal = Schema.Struct({
  step: Schema.String,
  tag: Schema.NullOr(Schema.String),
  end: Schema.optionalKey(Schema.String),
  refusal: Schema.optionalKey(Schema.String),
});
export type HqWorkGoal = typeof HqWorkGoal.Type;

/** What runs for a Work key now, and what failed for it. */
export const HqWorkActivity = Schema.Array(Schema.Literals(["preview", "stage", "release"]));
export const HqWorkFailures = Schema.Array(
  Schema.Literals(["preview", "stage", "release", "task"]),
);
/** Who holds a Work key: a person's Zerops user ID or a Mate's project ID. */
export const HqWorkHolder = Schema.NullOr(
  Schema.Struct({ kind: Schema.String, id: Schema.String }),
);

/**
 * HQ's verdict on one Work key, on the change's or task's own record: its title and standing, and
 * the app-work row's activity, failures, holder and acceptance for that key.
 */
export const HqWorkVerdict = Schema.Struct({
  key: Schema.String,
  title: Schema.String,
  state: Schema.Union([HqWorkState, Schema.Literal("unknown")]),
  stands: Schema.NullOr(HqWorkKeyStands),
  ask: Schema.optionalKey(HqWorkAskOrNone),
  mine: Schema.optionalKey(Schema.Boolean),
  busy: Schema.optionalKey(HqWorkActivity),
  failed: Schema.optionalKey(HqWorkFailures),
  holder: Schema.optionalKey(HqWorkHolder),
  acceptedBy: Schema.optionalKey(Schema.String),
  askedOf: Schema.optionalKey(Schema.String),
  reach: Schema.optionalKey(HqWorkReach),
  goal: Schema.optionalKey(HqWorkGoal),
  setup: Schema.optionalKey(HqWorkSetup),
});
export type HqWorkVerdict = typeof HqWorkVerdict.Type;
