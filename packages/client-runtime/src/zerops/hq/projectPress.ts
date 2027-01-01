import type { HqDecision } from "@t3tools/shared/hqOffers";
import type { HqProjectMay } from "@t3tools/shared/hqStream";

import { hqOfferWords, rightRefusalWords } from "./refusals.ts";

type Subject = { readonly may?: HqProjectMay | undefined };
type Act =
  | "app_deletion"
  | "app_rename"
  | "create_app"
  | "add_mate"
  | "add_stage"
  | "put_live"
  | "create_production"
  | "stage_removal"
  | "production_removal"
  | "deploy_key"
  | "set_up_mate"
  | "mate_start"
  | "mate_stop"
  | "mate_restart"
  | "mate_deletion"
  | "mate_rename"
  | "mate_handover"
  | "project_move"
  | "detach"
  | Right;

/** HQ's acts that are a right alone: no operation of theirs holds them. */
type Right =
  | "any_task"
  | "structure"
  | "access"
  | "hand_over"
  | "push_repo"
  | "merge_change"
  | "observe_mate"
  | "edit_mate_record"
  | "delete_project"
  | "keep_deploy_token"
  | "redeploy"
  | "remove_production";

/** This window's own code for a press whose answer was lost (`data/heldPresses.ts`). */
export const UNCONFIRMED = "unconfirmed";
/** This window's own code for a press refused after its answer was lost: it may be made again. */
export const PROJECT_REFUSED = "refused";
export const PRESS_UNCONFIRMED = "Not confirmed yet. Checking again.";

/**
 * What a surface says itself of a press that went wrong: nothing where only its answer was lost,
 * which the press's own answer tells in its place until HQ is heard.
 */
export const ownTrouble = (said: string): string | undefined =>
  said === PRESS_UNCONFIRMED ? undefined : said;

/**
 * HQ's codes for what holds a press whoever makes it: the reader's right to it stands. Any other
 * code says the right itself is missing, except `unread`: Zerops has not said.
 */
const HOLDS: ReadonlySet<string> = new Set([
  UNCONFIRMED,
  "birth_bound",
  "birth_project_unplaced",
  "chief_stays",
  "hq_project",
  "mate_record_missing",
  "mate_service_unknown",
  "operation_in_flight",
  "operation_running",
  "project_write_in_flight",
  "setup_unavailable",
  "slot_taken",
  "stage_rollout_running",
]);

/**
 * The one ready answer about a press, which every surface draws as it is: `offered`; `held` in its
 * place, grey, with `why` beside it, while something passing holds it or nobody has answered
 * (`unread`); `absent` where the right is not the reader's, `why` saying who can. Offered, its
 * `note` is HQ's word on what the press also does, its `refused` why the last one was not taken.
 */
export type ProjectPress =
  | { readonly kind: "offered"; readonly note?: string; readonly refused?: string }
  | { readonly kind: "held"; readonly why: string; readonly unread?: true }
  | { readonly kind: "absent"; readonly why: string };

/** The answer before HQ has given one. */
export const UNREAD_PRESS: ProjectPress & { readonly kind: "held" } = {
  kind: "held",
  why: "Mate's servers haven't answered yet.",
  unread: true,
};

/** Whether the act is the reader's to do at all, whatever holds it now. */
export function pressRight(answer: ProjectPress): "yes" | "no" | "unknown" {
  if (answer.kind === "absent") return "no";
  return answer.kind === "held" && answer.unread === true ? "unknown" : "yes";
}

/** What the press also does, in HQ's words: told before it is made, never as a failure. */
export const pressNote = (answer: ProjectPress): string | undefined =>
  answer.kind === "offered" ? answer.note : undefined;

/** Why the last press was not taken, where only its own place can still say so. */
export const projectPressRefused = (answer: ProjectPress): string | undefined =>
  answer.kind === "offered" ? answer.refused : undefined;

/** What stands beside the press: why it is held, why the last one failed, or what it also does. */
export const pressSaid = (answer: ProjectPress): string | undefined =>
  answer.kind === "offered" ? (answer.refused ?? answer.note) : answer.why;

/**
 * Set up Mate as a project's row draws it: offered, or grey while a press of it is unanswered. A
 * setup HQ itself holds is the row's own progress, and draws no press.
 */
export function setUpOffer(subject: Subject | null | undefined): {
  readonly setUpOffered?: true;
  readonly setUpHeld?: string;
  readonly setUpNote?: string;
} {
  const answer = projectPress(subject, "set_up_mate");
  if (answer.kind === "offered") {
    const note = pressSaid(answer);
    return { setUpOffered: true, ...(note === undefined ? {} : { setUpNote: note }) };
  }
  return answer.why === PRESS_UNCONFIRMED ? { setUpOffered: true, setUpHeld: answer.why } : {};
}

/** Why the press can't be made now, for a dialog already open; nothing where it can. */
export const pressWhy = (answer: ProjectPress): string | undefined =>
  answer.kind === "offered" ? undefined : answer.why;

/** The organization's act whose refusal HQ says for the same refusal of an act on everything in it. */
const CARRIED_BY: ReadonlyArray<readonly [Act, string]> = [
  ["add_mate", "add_mate"],
  ["add_stage", "add_stage"],
  ["create_production", "add_stage"],
  ["put_live", "add_stage"],
  ["app_rename", "structure"],
  ["app_deletion", "structure"],
  ["mate_handover", "hand_over"],
];

/**
 * A project's or a Mate's answers with the refusals HQ says on the organization alone (mate-hq
 * spec/live.md): each stands for an act the subject's own answers leave out.
 */
export function mayWithin(
  own: HqProjectMay | undefined,
  organization: HqProjectMay | undefined,
): HqProjectMay | undefined {
  if (own === undefined || organization === undefined) return own;
  const carried = CARRIED_BY.flatMap(([act, carrier]) => {
    if (own.some((told) => told.act === act)) return [];
    const refused = organization.find(
      (answer) => answer.act === carrier && answer.not !== undefined && answer.not !== "unread",
    );
    return refused === undefined ? [] : [{ ...refused, act }];
  });
  return carried.length === 0 ? own : [...own, ...carried];
}

export function projectPress(subject: Subject | null | undefined, act: Act): ProjectPress {
  const matches = subject?.may?.filter((answer) => answer.act === act);
  const answer = matches?.[0];
  if (!answer || matches?.length !== 1 || answer.not === "") return UNREAD_PRESS;
  const line = answer.line?.trim() || undefined;
  if (answer.not === undefined) return line ? { kind: "offered", note: line } : { kind: "offered" };
  if (answer.not === "unread")
    return line === undefined ? UNREAD_PRESS : { kind: "held", why: line, unread: true };
  if (answer.not === PROJECT_REFUSED)
    return line === undefined ? UNREAD_PRESS : { kind: "offered", refused: line };
  if (HOLDS.has(answer.not)) return line === undefined ? UNREAD_PRESS : { kind: "held", why: line };
  // A right comes as its code alone, in our words.
  const why = line ?? hqOfferWords({ kind: "refused", reason: answer.not });
  return { kind: "absent", why };
}

/**
 * The reader's right to an act as a `can` record carries it, whatever holds the press now;
 * `undefined` while HQ has not said it, or Zerops has not told HQ.
 */
export function rightDecision(
  may: HqProjectMay | undefined,
  act: Act,
): (HqDecision & { readonly allow: boolean }) | undefined {
  const press = projectPress({ may }, act);
  const right = pressRight(press);
  if (right === "unknown") return undefined;
  if (press.kind !== "absent") return { allow: true };
  const reason = may!.find((answer) => answer.act === act)!.not!;
  return rightRefusalWords(reason) === undefined
    ? { allow: false, reason, line: press.why }
    : { allow: false, reason };
}
