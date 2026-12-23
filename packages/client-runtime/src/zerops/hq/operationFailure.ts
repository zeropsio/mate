import { oneOrMany } from "@t3tools/shared/listWords";
import type { HqOperationFailure } from "@t3tools/shared/hqOperationFailure";
import { CHIEF_ALREADY_REGISTERED, zeropsRefusedWords } from "./refusals.ts";

/**
 * How a stopped operation is said to people, by who stopped it (`origin`, `mate-hq
 * spec/protocol.md` "Operation failures"). Every surface that shows a failure says it through
 * these two functions; a program decides on `origin` and `code`, never on these words.
 */

/** A Zerops process the step followed failed: one sentence per HQ code of the spec's list. */
const PROCESS_FAILED = new Map<string, string>([
  ["project_create_failed", "Zerops could not create the project."],
  ["project_delete_failed", "Zerops could not delete the project."],
  ["build_failed", "Zerops could not build the Mate's service."],
  ["restart_failed", "Zerops could not restart the Mate's service."],
  ["stop_failed", "A service failed to stop in Platform."],
  ["start_failed", "A service failed to start in Platform."],
]);

/** Zerops itself failed a process the step followed: nothing is wrong in the person's work. */
const ZEROPS_PLATFORM_ERROR = "zerops_platform_error";

const platformErrorWords = (step: string): string =>
  step === "import"
    ? "Zerops had an internal error while building the Mate's service. Nothing is wrong with your project."
    : "Zerops had an internal error. Nothing is wrong on your side.";

/** HQ can no longer follow the work for its maker, which says nothing of the work itself. */
const ACCESS_LOST = "access_lost";

const ACCESS_LOST_WORDS =
  "HQ can no longer act for its maker on this project. Zerops may still be finishing it.";

/** Zerops stopped answering a read: nothing is known to have failed, and Continue reads again. */
const ZEROPS_NOT_ANSWERING = "zerops_not_answering";

const ZEROPS_NOT_ANSWERING_WORDS = "Zerops has not been answering, so HQ stopped asking.";

/** Zerops let the operation's token delete no token of an Owner's (only an Owner deletes one). */
const TOKEN_DELETE_REFUSED = "token_delete_refused";

/** The word on the button of HQ's one Continue offer: what the press does for this reason. */
export type WaitingPress = "Continue" | "Try again";

/** What a press says while HQ takes it. */
export const PRESSING: Readonly<Record<WaitingPress, string>> = {
  Continue: "Continuing…",
  "Try again": "Trying again…",
};

/** A waiting operation as its maker reads it: the press, a row's clause, the whole sentence. */
export interface WaitingWords {
  readonly press: WaitingPress;
  readonly why: string;
  readonly line: string;
}

/** The one list of waiting reasons: the work resumes, a failed step is sent again, or it reads. */
const WAITING = new Map<string, WaitingWords>([
  [
    "token_expired",
    {
      press: "Continue",
      why: "your Zerops sign-in ran out",
      line: "Your Zerops sign-in ran out before it finished. Continue gives HQ your current one.",
    },
  ],
  [
    ACCESS_LOST,
    {
      press: "Continue",
      why: "HQ can no longer act for you on this project",
      line: `${ACCESS_LOST_WORDS} Continue to check where it stands.`,
    },
  ],
  [
    ZEROPS_PLATFORM_ERROR,
    {
      press: "Try again",
      why: "Zerops had an internal error",
      line: `${platformErrorWords("")} Try again when you are ready.`,
    },
  ],
  [
    // Only a hand-over waits on it (an Admin may not revoke an Owner's key); any Owner continues it.
    TOKEN_DELETE_REFUSED,
    {
      press: "Continue",
      why: "only an organization owner can revoke its old key",
      line: "Zerops lets only an organization owner revoke the key it replaced. An owner's Continue finishes it.",
    },
  ],
  [
    ZEROPS_NOT_ANSWERING,
    {
      press: "Try again",
      why: "Zerops is not answering",
      line: `${ZEROPS_NOT_ANSWERING_WORDS} Nothing is known to have failed. Try again when you are ready.`,
    },
  ],
]);

const WAITING_UNKNOWN: WaitingWords = {
  press: "Continue",
  why: "it waits for you to continue it",
  line: "It stopped and waits for you to continue it.",
};

/** A waiting failure's words by its code; a reason this build does not know resumes. */
export const waitingWords = (code: string): WaitingWords => WAITING.get(code) ?? WAITING_UNKNOWN;

/** What a Zerops platform error's reader can do next, as HQ's state and offers say. */
export type PlatformErrorWay = "continue" | "maker-continues" | "ended";

const PLATFORM_ERROR_WAY: Record<PlatformErrorWay, string> = {
  continue: "Try again when you are ready.",
  "maker-continues": "Only its maker can try again, while they have access to the project.",
  ended: "This setup cannot be tried again.",
};

/** The whole line of a Zerops platform error for a reader with `way`; null for any other failure. */
export function platformErrorLine(
  failure: HqOperationFailure,
  way: PlatformErrorWay,
): string | null {
  if (failure.origin !== "zerops_process" || failure.code !== ZEROPS_PLATFORM_ERROR) return null;
  return `${platformErrorWords(failure.step)} ${PLATFORM_ERROR_WAY[way]}`;
}

/** The whole line of a birth waiting on lost access; null for any other failure. */
export function accessLostLine(failure: HqOperationFailure, continues: boolean): string | null {
  if (failure.origin !== "hq" || failure.code !== ACCESS_LOST) return null;
  return `${ACCESS_LOST_WORDS} ${
    continues
      ? "Continue to check where it stands."
      : "Its maker can continue it once their access is back."
  }`;
}

/** HQ's code for a check of an operation Zerops refused: it is not Zerops' own, so never shown. */
const OBSERVATION_REFUSED = "operation_observation_refused";

/** HQ's deploy-token stops and what happened before a person can start again. */
const DEPLOY_TOKEN_STOPPED = new Map<string, string>([
  [TOKEN_DELETE_REFUSED, "Only an organization owner can delete this environment's deploy token."],
  [
    "deploy_token_mint_failed",
    "HQ lost Zerops' answer about the new deploy token, and Zerops lists none.",
  ],
  ["deploy_token_keep_failed", "HQ could not keep the deploy token and deleted it in Platform."],
]);

/**
 * The operations a deploy-token stop leaves to a new start: a `deploy_key` sets up or renews the
 * key afresh. An `environment` or `put_live` stops there with its environment already held, so a
 * second start is refused; the environment's own deploy key goes on from its place.
 */
const DEPLOY_TOKEN_RESTARTS: ReadonlySet<string> = new Set(["deploy_key"]);

/** The refused id precedes the remaining ids when HQ sends a list. */
function deployTokenIds(failure: HqOperationFailure): readonly string[] {
  if (failure.tokenIds !== undefined && failure.tokenIds.length > 0) return failure.tokenIds;
  return failure.tokenId === undefined ? [] : [failure.tokenId];
}

/** The other HQ stops, one sentence per code of the spec's closed list. */
const HQ_STOPPED = new Map<string, string>([
  ["token_expired", "Your Zerops sign-in ran out before it finished."],
  [ACCESS_LOST, ACCESS_LOST_WORDS],
  [ZEROPS_NOT_ANSWERING, ZEROPS_NOT_ANSWERING_WORDS],
  [
    "project_create_failed",
    "Zerops did not answer when the project was created. It may exist in Platform: check there before trying again.",
  ],
  ["project_not_gone", "Zerops still lists the project after its deletion ended."],
  ["project_gone", "The project no longer exists in Platform."],
  [
    "project_in_other_organisation",
    "Zerops has this project in another organization, so HQ did not delete it.",
  ],
  ["app_not_found", "HQ could no longer find the application."],
  [
    "app_has_mate",
    "HQ kept the application because it still has a Mate, a plain project, or a Mate setup in progress.",
  ],
  [
    "placed_or_production_taken",
    "The project is already placed, or this application already has a production.",
  ],
  [
    "access_not_allowed",
    "You changed the access of someone only an organization owner may change. Start again without that change.",
  ],
  [
    "client_outdated",
    "This page was open since before an update of Mate, so nothing was created. Start again.",
  ],
  ["environment_name_taken", "This application already has an environment with that name."],
  ["environment_not_found", "HQ could no longer find the environment."],
  ["invalid_recipe", "HQ could not use the recipe to set up the environment."],
  [
    "deploy_token_refused",
    "HQ could not use the environment's deploy token to set up its services.",
  ],
  [
    "project_write_in_flight",
    "An earlier change to the project has not settled yet. Try again in a moment.",
  ],
  [
    "stage_apply_in_flight",
    "A change to the stage has not settled. The project is still in its application.",
  ],
  ["superseded", "Deleting a Mate on its project ended this setup."],
  [
    "ended",
    "It was ended while it waited. Anything it made stays and can be deleted, and a request already at Zerops may still finish.",
  ],
  ["several_containers", "The project holds several Mate services."],
  [
    "isolation_blocked",
    "The project's sshIsolation or envIsolation variable blocks the Mate's service by name (a -service@ rule). Remove that rule from the project's variables in Platform, then set up the Mate again.",
  ],
  ["mate_service_unknown", "HQ could not find this Mate's service to give it a new key."],
  [
    "busy",
    "The Mate's service is busy in Platform. HQ stopped the restart without sending another request.",
  ],
  [
    "renamed_since",
    "The project's name changed in Platform after this rename was planned. HQ did not rename it.",
  ],
  [
    "rename_refused",
    "HQ could not finish the rename. Zerops refused it or the project no longer has its Mate tag.",
  ],
  ["renames_left", "Some projects could not be renamed. Check each project's result."],
  ["effect_failed", "HQ stopped applying the proposal. See the proposal's outcome for the reason."],
  ["another_persons_chief", "The project is registered as another person's Chief."],
  ["chief_already_registered", CHIEF_ALREADY_REGISTERED],
  [
    "invitation_moved",
    "Their invitation changed in Platform after this started, so nothing was sent again.",
  ],
  ["not_invited", "They are no longer waiting on an invitation: they joined, or it was withdrawn."],
  [
    "names_required",
    "Zerops has no account for this address any more and needs their first and last name. Invite them again.",
  ],
  ["not_member", "They are no longer in the organization."],
  [
    "grant_lost",
    "Zerops still didn't show the read access after HQ gave it several times. The request stays open, so an Owner or Admin can grant it again.",
  ],
]);

/**
 * The failure in words, one form per origin: Zerops' refusal with Zerops' own sentence as sent (its
 * code where it gave none), a failed Zerops process and HQ's own stop each as their sentence, and a
 * code or origin this build does not know as the code, for the kind of operation it ended (HQ's
 * `kind`): a deploy-token stop says to start it again only where a new start can follow.
 */
export function operationFailureWords(failure: HqOperationFailure, kind: string): string {
  if (failure.origin === "zerops" && failure.code === OBSERVATION_REFUSED)
    return "Zerops would not let HQ check how this went, so its result may still change.";
  if (failure.origin === "zerops")
    return zeropsRefusedWords(failure.code, failure.zerops?.words ?? null);
  if (failure.origin === "zerops_process" && failure.code === ZEROPS_PLATFORM_ERROR)
    return platformErrorWords(failure.step);
  if (failure.origin === "zerops_process")
    return PROCESS_FAILED.get(failure.code) ?? `Zerops could not finish it: ${failure.code}`;
  if (failure.origin === "hq") {
    const deployTokenWords = DEPLOY_TOKEN_STOPPED.get(failure.code);
    const words =
      deployTokenWords ?? HQ_STOPPED.get(failure.code) ?? `HQ stopped it: ${failure.code}`;
    const restart =
      deployTokenWords !== undefined &&
      failure.code !== TOKEN_DELETE_REFUSED &&
      DEPLOY_TOKEN_RESTARTS.has(kind);
    const ids = deployTokenIds(failure);
    if (ids.length > 0) {
      const token = oneOrMany(ids.length, "token", "tokens");
      const next = restart ? ", then start it again." : ".";
      return `${words} Delete ${token} ${ids.join(", ")} in Platform${next}`;
    }
    return restart ? `${words} Start it again.` : words;
  }
  return `HQ stopped it: ${failure.code}`;
}

/**
 * Zerops' whole answer, for people to read or hand to support: the failure exactly as HQ sent it,
 * for a refusal by Zerops, and null for a stop Zerops never answered.
 */
export function operationFailureDetails(failure: HqOperationFailure): string | null {
  return failure.origin === "zerops" ? JSON.stringify(failure, null, 2) : null;
}
