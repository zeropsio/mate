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
} as const;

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
}): ReadonlyArray<AddPlaceFactWords> {
  return [
    { label: "Shows", value: stageShows(input.draft) },
    { label: "Who opens it", value: stageOpenedBy(input.project, input.chosen) },
    ...(input.draft.ownMate ? [{ label: "Its Mate", value: "Someone builds directly in it" }] : []),
    { label: "Creates", value: placeCreates(input.zeropsName, input.creates) },
    ...(input.costs === "" ? [] : [{ label: "Costs", value: input.costs }]),
  ];
}
