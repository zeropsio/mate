/**
 * Deleting a Mate, in words and rules: what its dialog says, when the name is typed, and where the
 * viewer stands once it is gone.
 *
 * A Mate is its workspace — one Zerops project — so deleting it takes that project off Zerops
 * with its services and whatever is in them, and its conversations, which live in its container,
 * go with it. The dialog says so in one paragraph and asks for the Mate's name, typed, before its
 * button deletes anything: nothing about this can be undone.
 */
import type { ZeropsEnvironmentServices } from "@t3tools/client-runtime/zerops";
import type { HqBirthLeft } from "@t3tools/client-runtime/zerops/hq";
import type { ZeropsCandidate } from "@t3tools/client-runtime/zerops/candidates";

import { stageSaid } from "~/zerops/stage.logic";

/** What a Mate on its way off Zerops says: its dialog's button, and its row's line. */
export const MATE_DELETING_WORD = "Deleting…";

/** What the Delete dialog (`ZeropsDeleteDialog`) says. */
export interface DeleteWords {
  /** "Delete Quinn?" */
  readonly title: string;
  /** The one paragraph: what goes, and that it does not come back. */
  readonly body: string;
  /** The button: "Delete Quinn". */
  readonly submit: string;
  /** The button while the platform answers. */
  readonly pending: string;
}

/**
 * Every service the deletion takes off Zerops, counted from what its row already read: its
 * developer's (`summarizeEnvironmentServices`) and the Mate's own container, which that summary
 * leaves out — the services the project shows in Zerops (e2e 2026-10-03: zcp, appdev and
 * appstage read "its 2 services"). `undefined` while its services are unread.
 */
export function deleteMateServiceCount(
  candidate: { readonly service?: ZeropsCandidate["service"] },
  /** Its project's services (`candidateHoldingAtom`); `undefined` while unread. */
  services: Pick<ZeropsEnvironmentServices, "hostnames"> | undefined,
): number | undefined {
  const own = services?.hostnames.length;
  if (own === undefined) return undefined;
  return candidate.service === undefined ? own : own + 1;
}

/**
 * What goes with the environment (`deleteMateServiceCount`), in the singular or the plural; no
 * service at all; not read yet, and the words carry no number they cannot back.
 */
function whatGoesWithIt(services: number | undefined): string {
  if (services === undefined) return "with its services and everything in them";
  if (services === 0) return "with everything in it";
  if (services === 1) return "with its 1 service and everything in it";
  return `with its ${services} services and everything in them`;
}

/**
 * The last Mate in its project's Delete, the first line of what goes: deleting the project deletes
 * it first, with its conversations and its workspace.
 */
export function lastMateGoes(name: string, services: number | undefined): string {
  return `${name}, its conversations, and its workspace ${whatGoesWithIt(services)}`;
}

export function deleteMateWords(input: {
  /** The Mate's name. */
  readonly name: string;
  /** Its environment's name: the Zerops project it lives in. */
  readonly environment: string;
  /** Every service that goes with it (`deleteMateServiceCount`); `undefined` while unread. */
  readonly services: number | undefined;
  /** Whose Mate it is, where that is a colleague — "Ada's Mate", as its row says it. */
  readonly owner: string | undefined;
  /** What stays of its project (`deletionOffer`), its last sentence; absent: it stands in none. */
  readonly stays?: string | undefined;
  /** The Stage this Mate is the own Mate of, as its page heads it; absent: it is none's. */
  readonly stage?: string | undefined;
}): DeleteWords {
  const { name, environment, owner, stays } = input;
  const whose = owner === undefined ? "" : `${name} is ${owner}'s Mate. `;
  // Its workspace is the Stage's Zerops project, so the Stage goes too (HQ drops it with the Mate).
  const stage =
    input.stage === undefined
      ? ""
      : `This Mate is ${stageSaid(input.stage).it}'s own, so deleting it removes ${stageSaid(input.stage).it} from this project too. `;
  return {
    title: `Delete ${name}?`,
    body:
      `${whose}${stage}The workspace ${environment} goes from Zerops ${whatGoesWithIt(input.services)}, ` +
      `and ${name}'s conversations go with it. Anything ${name} hasn't pushed is lost. ` +
      "This can't be undone." +
      (stays === undefined ? "" : ` ${stays}`),
    submit: `Delete ${name}`,
    pending: MATE_DELETING_WORD,
  };
}

/**
 * The dialog of a Mate whose project another organization has now: it only leaves this one, so no
 * name is typed. `opensCode`: with it goes the application's last project, which bounded who reads
 * its code.
 */
export function deleteMovedMateWords(name: string, opensCode: boolean): DeleteWords {
  return {
    title: `Delete ${name}?`,
    body:
      `This removes ${name} from this organization. Nothing is deleted in the organization that has ` +
      "the project now. Its open Drafts here will close." +
      (opensCode
        ? " Everyone in the organization will be able to read this application's code and changes. To avoid that, delete the application."
        : ""),
    submit: `Delete ${name}`,
    pending: MATE_DELETING_WORD,
  };
}

/** The verb in a Mate's menu: its name, and the dialog it opens. */
export function deleteMateVerb(name: string): string {
  return `Delete ${name}…`;
}

/**
 * Whether the typed text is the Mate's name: exactly, spaces around it aside — the case, and any
 * space inside it, as the name is spelled.
 */
export function deleteMateConfirmed(typed: string, name: string): boolean {
  const trimmed = typed.trim();
  return trimmed.length > 0 && trimmed === name;
}

/**
 * Whether the delete dialog's one press takes a press: its name typed where it asks it, and no
 * other change holding the application (`held`, said before anything is typed). One confirm per
 * dialog: no slide beside the press (Karel 12-20 14:10).
 */
export function deletePressOpen(input: {
  readonly typed: string;
  readonly name: string;
  readonly asksName: boolean;
  readonly held: string | undefined;
}): boolean {
  return (
    input.held === undefined && (!input.asksName || deleteMateConfirmed(input.typed, input.name))
  );
}

/**
 * The name field's accessible label and its one state, including anything else holding Delete.
 * A name matches by `deleteMateConfirmed`: spelled the same, spaces around it aside.
 */
export function confirmNameWords(input: {
  readonly name: string;
  readonly typed: string;
  readonly hold?: string | null;
}): {
  readonly label: string;
  readonly state: "empty" | "differs" | "held" | "matches";
  readonly line: string;
} {
  const matches = deleteMateConfirmed(input.typed, input.name);
  const label = `Type ${input.name} to confirm`;
  if (!matches)
    return input.typed.trim() === ""
      ? { label, state: "empty", line: "Capitals, spaces and dashes count." }
      : { label, state: "differs", line: "Not the same yet: capitals, spaces and dashes count." };
  if (input.hold != null) return { label, state: "held", line: input.hold };
  return { label, state: "matches", line: "Matches" };
}

/** Where the viewer stands once the platform took the Mate. */
type DeleteLanding =
  | { readonly kind: "stay" }
  | { readonly kind: "mate"; readonly projectId: string }
  | { readonly kind: "projects" };

/**
 * Where the viewer goes once a Mate is deleted: nowhere, unless they were in its conversation —
 * then the next Mate of its project they may open, the one before it where it was the last, and
 * the projects where it stood alone.
 */
export function landingAfterDelete(input: {
  readonly deleted: string;
  /** The Mate whose conversation is open, if any. */
  readonly viewing: string | undefined;
  /**
   * The Mates of the deleted one's project in the menu's order, it among them; `opens` is false
   * for one the viewer may not open, or one going too.
   */
  readonly siblings: ReadonlyArray<{ readonly projectId: string; readonly opens: boolean }>;
}): DeleteLanding {
  if (input.viewing !== input.deleted) return { kind: "stay" };
  const at = input.siblings.findIndex((mate) => mate.projectId === input.deleted);
  const opens = (mate: { readonly projectId: string; readonly opens: boolean }) =>
    mate.opens && mate.projectId !== input.deleted;
  const after = at === -1 ? undefined : input.siblings.slice(at + 1).find(opens);
  const before = at === -1 ? undefined : input.siblings.slice(0, at).findLast(opens);
  const next = after ?? before;
  return next === undefined ? { kind: "projects" } : { kind: "mate", projectId: next.projectId };
}

/** Where this page goes after its project deletion finishes. */
export function landingAfterProjectDelete(place: "git" | "menu" | "gone", appId: string) {
  if (place === "git") return { to: "/git" as const, search: { appId } };
  if (place === "menu")
    return { to: "/projects/$projectKey" as const, params: { projectKey: appId } };
  return { to: "/zerops" as const };
}

/** Each thing an adopted birth's attempt left in the project, as its Delete dialog names it. */
const LEFT_WORDS: Readonly<Record<HqBirthLeft, string>> = {
  zcp_service: "its zcp service",
  mate_key: "the Mate key it made, which no longer works",
  mate_tag: "the project's mate tag",
  isolation: "the isolation settings it changed",
  owner_grant: "the owner access it granted",
  zcp_enabled:
    "the Mate settings it wrote to the project's own zcp service, which now refuses that key",
};

/** The setup's identified key and service are cleaned up; other recorded changes stay. */
export function adoptedBirthDeleteBody(left: ReadonlyArray<HqBirthLeft> | undefined): string {
  const stops =
    "This removes the unfinished setup. The Mate key and the service it made are deleted; the project and its existing services stay.";
  const check = "Check the project in Platform for any other changes the setup made.";
  if (left === undefined) return `${stops} This setup is no longer open. ${check}`;
  const remaining = left.filter((thing) => thing !== "mate_key" && thing !== "zcp_service");
  if (remaining.length === 0) return `${stops} ${check}`;
  return `${stops} It also left these changes in the project: ${remaining.map((thing) => LEFT_WORDS[thing]).join(", ")}. ${check}`;
}

/** What HQ says an open birth left now, by its id; `undefined` once HQ holds it open no more. */
export function openBirthLeft(
  births: ReadonlyArray<{ readonly id: string; readonly left?: ReadonlyArray<HqBirthLeft> }>,
  birthId: string,
): ReadonlyArray<HqBirthLeft> | undefined {
  const birth = births.find((birth) => birth.id === birthId);
  return birth === undefined ? undefined : (birth.left ?? []);
}

/** What each operation is called in a sentence, by HQ's operation kind. */
const OPERATION_NOUNS: Readonly<Record<string, string>> = {
  mate_deletion: "deletion",
  birth_deletion: "deletion",
  project_move: "move",
  mate_restart: "restart",
  mate_stop: "stop",
  mate_start: "start",
  mate_rename: "rename",
  mate_handover: "handover",
};

/**
 * Why HQ refused a Mate's deletion with `operation_in_flight`, from the operation its project
 * carries: a running one, or one that stopped and waits that this deletion may not end (another
 * person's, a deletion's, an effect's). A deletion says it is already under way only when the
 * operation is a deletion; a stopped one points at its End. An operation the web does not know,
 * or none read, says another change.
 */
export function mateDeletionInFlightWords(
  operation: { readonly kind: string; readonly stopped: boolean } | undefined,
): string {
  const noun = operation === undefined ? undefined : OPERATION_NOUNS[operation.kind];
  if (operation === undefined || noun === undefined)
    return "Another change to this Mate is still under way. Delete it once that ends.";
  if (noun === "deletion")
    return operation.stopped
      ? "This Mate's deletion stopped. Continue or end it from the Mate's page."
      : "This Mate is already being deleted.";
  return operation.stopped
    ? `This Mate's ${noun} stopped and still waits. End it, then delete the Mate.`
    : `This Mate's ${noun} is still under way. Delete it once that ends.`;
}
