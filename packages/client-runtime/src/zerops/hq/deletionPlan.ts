/**
 * HQ's plan of a project's deletion (`POST /api/apps/{appId}/deletion/plan`): every part with what
 * becomes of it and what the person may choose, the one act the press starts, and the basis that
 * press names. What a deletion takes is read here and nowhere computed again.
 */
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

const HqDeletionFate = Schema.Literals(["goes", "stays", "let_go"]);
export type HqDeletionFate = typeof HqDeletionFate.Type;

const HqDeletionPart = Schema.Struct({
  /** `mate`, `birth`, `plain`, `stage`, `production`, `environment`, `repo`, `setup` or `unread`. */
  part: Schema.String,
  /** Absent where HQ names it to nobody: a part hidden from the person or not read. */
  id: Schema.optionalKey(Schema.String),
  name: Schema.optionalKey(Schema.String),
  fate: HqDeletionFate,
  /** The fates the person may choose, HQ's own first; empty where there is no choice. */
  may: Schema.Array(HqDeletionFate),
  why: Schema.optionalKey(Schema.String),
  line: Schema.String,
  /** The parts it stands or falls with, by id. */
  with: Schema.optionalKey(Schema.Array(Schema.String)),
  confirm: Schema.optionalKey(Schema.Literal("slide")),
});
export type HqDeletionPart = typeof HqDeletionPart.Type;

const HqDeletionAct = Schema.Literals(["mate_deletion", "app_deletion"]);

const HqDeletionPlan = Schema.Struct({
  appId: Schema.String,
  act: HqDeletionAct,
  /** The Mate's project a `mate_deletion` starts on. */
  projectId: Schema.optionalKey(Schema.String),
  parts: Schema.Array(HqDeletionPart),
  /** Its press's `basis`, or why there is no press now. */
  may: Schema.Union([
    Schema.Struct({ act: HqDeletionAct, basis: Schema.NonEmptyString }),
    Schema.Struct({ act: HqDeletionAct, not: Schema.NonEmptyString, line: Schema.String }),
  ]),
  summary: Schema.String,
});
export type HqDeletionPlan = typeof HqDeletionPlan.Type;

/** One part's fate as the person set it, by the id HQ's plan gave it. */
export interface HqDeletionChoice {
  readonly part: string;
  readonly id: string;
  readonly fate: HqDeletionFate;
}

/** What the person reviewed, as a deletion's start says it back to HQ. */
export interface HqDeletionReview {
  readonly id: string;
  readonly appId: string;
  readonly basis: string;
  readonly choices: ReadonlyArray<HqDeletionChoice>;
}

const decode = Schema.decodeUnknownOption(HqDeletionPlan);

/**
 * HQ's answer as `appId`'s plan; none where it is another project's, its press is of another act
 * than the plan, or a Mate's deletion names no Mate: a plan that cannot be read offers no press.
 */
export function readDeletionPlan(answer: unknown, appId: string): Option.Option<HqDeletionPlan> {
  return Option.filter(
    decode(answer),
    (plan) =>
      plan.appId === appId &&
      plan.may.act === plan.act &&
      (plan.act === "app_deletion" || plan.projectId !== undefined),
  );
}
