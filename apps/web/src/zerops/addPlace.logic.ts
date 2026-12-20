/**
 * Adding a place, Stage or Production, in one confirm (`AddPlaceDialog`): what its face says, as
 * facts of what the press makes, from what the sheets already read. Pure.
 */

import type { StageDraft } from "./stage.logic";
import type { PutLiveService } from "./putLive.logic";

/** One fact on the dialog's face; `undefined` while it is read. */
export interface AddPlaceFactWords {
  readonly label: string;
  readonly value: string | undefined;
}

export const ADD_STAGE_WORDS = {
  title: (project: string) => `Add a Stage to ${project}`,
  line: "Your app at its own lasting address, shared by everyone on the project.",
  press: "Add a Stage",
  working: "Adding a Stage…",
  /** The row's press, which opens the dialog. */
  open: "Add a Stage…",
  again: "Start again…",
  /** Creates, while the typed name cannot be sent: the project follows the name, never another. */
  createsUnnamed: "Waits for a free name",
  /** The press's reason while Zerops' project limit stands (`CreditForecastLine` says why above). */
  limitHold: "Waits until the organization is verified.",
} as const;

/** A place whose last run stopped, said beside the press with its way to the steps. */
export const PLACE_STOPPED_WORDS = {
  line: "The last try stopped.",
  details: "See its steps",
} as const;

export const PUT_LIVE_WORDS = {
  title: (project: string) => `Put ${project} live`,
  line: "Your app at its public address, for the people who use it.",
  press: "Put it live",
  working: "Putting it live…",
  open: "Put it live…",
  /** The press waits for who it is for, never answered for the person. */
  choose: "Choose who it is for first.",
  costsUnchosen: "Follows who it is for",
  /** Creates, where main has no setup file to read it from: nothing merged yet, or unreadable. */
  createsAbsent: "Known once a change is merged",
  createsUnreadable: "Mate can't read main's setup file now",
} as const;

/**
 * What Put it live's Creates says where main's setup file gives nothing to read (`absent`: nothing
 * merged; `unreadable`), or `undefined` where its services are said (read, or still being read).
 */
export function putLiveSetupWords(
  setup: "loading" | "present" | "absent" | "unreadable",
): string | undefined {
  if (setup === "absent") return PUT_LIVE_WORDS.createsAbsent;
  if (setup === "unreadable") return PUT_LIVE_WORDS.createsUnreadable;
  return undefined;
}

/** What a Stage shows: main or its branch, and when it updates. */
export function stageShows(draft: Pick<StageDraft, "source" | "branch" | "rule">): string {
  const from =
    draft.source === "branch"
      ? draft.branch.trim() === ""
        ? "a branch"
        : `the ${draft.branch.trim()} branch`
      : "main";
  return `${from}, ${draft.rule === "every-push" ? "updated on every push" : "updated only when you press Update"}`;
}

/** Who opens a Stage: everyone on the project, until the list is changed in Options. */
export function stageOpenedBy(project: string, chosen: number | undefined): string {
  // A changed list holds exceptions to the organization's roles, not everyone it reaches: the
  // count is said under Options, where the list is (`draftReach`).
  return chosen === undefined
    ? `Everyone on ${project}, at their level there`
    : "The people chosen under Options";
}

/** The Zerops project the press makes and the services in it; `undefined` while read. */
export function placeCreates(
  zeropsName: string | undefined,
  creates: ReadonlyArray<PutLiveService> | undefined,
): string | undefined {
  if (zeropsName === undefined || creates === undefined) return undefined;
  if (creates.length === 0) return `Zerops project ${zeropsName}`;
  return `Zerops project ${zeropsName} with ${creates.map(({ hostname }) => hostname).join(", ")}`;
}

/** The Stage dialog's facts: what it shows, who opens it, what it creates and costs. */
export function stageFacts(input: {
  readonly project: string;
  readonly draft: StageDraft;
  readonly zeropsName: string | undefined;
  readonly creates: ReadonlyArray<PutLiveService> | undefined;
  /** `""` where the setup file sets no running copy: no line. */
  readonly costs: string | undefined;
  /** How many people the changed list holds; `undefined` until it is changed. */
  readonly chosen: number | undefined;
  /** Why the typed name cannot be sent (`stageNameProblem`): Creates names no project then. */
  readonly nameProblem: string | undefined;
}): ReadonlyArray<AddPlaceFactWords> {
  return [
    { label: "Shows", value: stageShows(input.draft) },
    { label: "Who opens it", value: stageOpenedBy(input.project, input.chosen) },
    ...(input.draft.ownMate ? [{ label: "Its Mate", value: "Someone builds directly in it" }] : []),
    {
      label: "Creates",
      value:
        input.nameProblem === undefined
          ? placeCreates(input.zeropsName, input.creates)
          : ADD_STAGE_WORDS.createsUnnamed,
    },
    ...(input.costs === "" ? [] : [{ label: "Costs", value: input.costs }]),
  ];
}
