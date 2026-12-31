/**
 * Adding a place, Stage or Production, in one confirm (`AddPlaceDialog`): what its face says, from
 * what the sheets already read, and why its press waits, said once: at the press as one short
 * line, or above it as a notice, never both (`stageSays`, `putLiveSays`). Pure.
 */

import type { SetupReread } from "./addStage.logic";
import type { StageDraft } from "./stage.logic";
import type { PutLiveService } from "./putLive.logic";

export const ADD_STAGE_WORDS = {
  title: (project: string) => `Add a Stage to ${project}`,
  press: "Add a Stage",
  working: "Adding a Stage…",
  /** The row's press, which opens the dialog. */
  open: "Add a Stage…",
  again: "Start again…",
  /** The primary where only a Git branch can be a Stage here: it opens the Git form. */
  git: "Add as a Git branch…",
  waitsName: "Waits for a name.",
  waitsFreeName: "Waits for a free name.",
  waitsBranch: "Waits for a branch name.",
  setupMissing: {
    title: "No setup files for a Stage yet",
    line: "Ask the Mate to add them, then add the Stage.",
  },
  gitOnly: "A Stage can be added here only as a Git branch.",
} as const;

/** A place whose last run stopped, said beside the press with its way to the steps. */
export const PLACE_STOPPED_WORDS = {
  line: "The last try stopped.",
  details: "See its steps",
} as const;

export const PUT_LIVE_WORDS = {
  /** The first release, its own step since it creates Production: Put live (Aleš, Karel 12-20 23:12). */
  title: (project: string) => `Put ${project} live`,
  line: "Public on the internet. You get its address once it runs.",
  /** Under its title where no part of it gets an address. */
  unreached: "Nobody outside can open it. It gets no public address.",
  /** Its one question, asked by what the answers are: either is right for a real app (the owner, 12-24). */
  asks: (project: string) => `How should ${project} run?`,
  /** Over the one answer there is. */
  runs: (project: string) => `How ${project} runs`,
  /** What the pick decides for good: the kinds whose variant is set as they are made. */
  kept: (kept: string, app: boolean) =>
    app
      ? `You can change this later for the app, not for ${kept}.`
      : `This can't be changed later for ${kept}.`,
  press: "Put live",
  working: "Putting it live…",
  open: "Put live…",
  going: (project: string) => `Putting ${project} live`,
  live: (project: string) => `${project} is live`,
  stopped: (project: string) => `${project} didn't go live`,
  waits: (project: string) => `${project} waits for you`,
  /** Live, where who it is for is not known here. */
  liveLine: "Anyone with the address can open it.",
  carriesOn: "It carries on if you close this.",
  goesOut: "What goes out",
  wentOut: "What went out",
  askSetup: (mate: string) => `Ask ${mate} to write it\u2026`,
} as const;

/** What a Stage shows, in the dialog's line under its title: main or its branch. */
export function stageDialogLine(
  project: string,
  draft: Pick<StageDraft, "source" | "branch">,
): string {
  const branch = draft.branch.trim();
  const shows =
    draft.source === "main" ? "main" : branch === "" ? "a branch" : `the ${branch} branch`;
  return `${project} at its own lasting address, showing ${shows}.`;
}

/** Who opens a Stage: everyone on the project, until its list is changed. */
export function stageOpenedBy(project: string, changed: boolean): string {
  return changed ? "Only the people you chose" : `Everyone on ${project}`;
}

/**
 * What More options holds that differs from its default, said on its trigger, so a changed choice
 * speaks while a default stays silent: `undefined` while all stand at their default.
 */
export function stageOptionsChanged(
  draft: Pick<StageDraft, "source" | "branch" | "rule" | "ownMate">,
): string | undefined {
  const branch = draft.branch.trim();
  const changed = [
    ...(draft.source === "branch" ? [branch === "" ? "a branch" : `${branch} branch`] : []),
    ...(draft.rule === "manual" ? ["only manually"] : []),
    ...(draft.ownMate ? ["its own Mate"] : []),
  ];
  return changed.length === 0 ? undefined : changed.join(", ");
}

/**
 * The Zerops project the press makes and what runs in it, by kind (`Bun 1.4`), never by the
 * hostnames inside it; `undefined` while read.
 */
export function placeCreates(
  zeropsName: string | undefined,
  creates: ReadonlyArray<PutLiveService> | undefined,
): string | undefined {
  const project = placeProject(zeropsName, creates);
  return project === undefined ? undefined : `Zerops project ${project}`;
}

/** The new Zerops project by its name and what runs in it: "Almanac - production with Bun 1.4". */
export function placeProject(
  zeropsName: string | undefined,
  creates: ReadonlyArray<PutLiveService> | undefined,
): string | undefined {
  if (zeropsName === undefined || creates === undefined) return undefined;
  const kinds = [...new Set(creates.map(({ kind }) => kind))];
  return kinds.length === 0 ? zeropsName : `${zeropsName} with ${kinds.join(", ")}`;
}

/** What stands above the press where the way out is elsewhere; the press's line is empty then. */
export type StageNotice = "git-only" | "findings" | "limit" | "setup-missing";
export type PutLiveNotice = "findings" | "limit";

/**
 * Why the press waits, at the press: one short line, HQ's refusal, or that the last try stopped.
 * `none` where nothing waits, or a notice above says it.
 */
export type PlaceFoot =
  | { readonly kind: "none" }
  | {
      readonly kind: "reason";
      readonly words: string;
      /** The setup files could not be read: reads them again. */
      readonly again?: SetupReread | undefined;
    }
  | { readonly kind: "refused"; readonly words: string }
  | { readonly kind: "stopped" };

export interface PlaceSays<Notice> {
  readonly notice: Notice | undefined;
  readonly foot: PlaceFoot;
}

const NONE = { kind: "none" } as const;

/**
 * Add a Stage: the notice or the press's line, in one order: on its way, nothing; HQ's refusal; a
 * notice (only as a Git branch, what HQ found, the project limit, no setup files); the field that
 * holds it (its name, its branch); why the sheet waits; a stopped try.
 */
export function stageSays(input: {
  readonly sending: boolean;
  readonly refused: string | undefined;
  readonly gitOnly: boolean;
  readonly findings: boolean;
  readonly limit: boolean;
  readonly setupMissing: boolean;
  /** Which field holds it, and whether the name is taken (`stageNameTaken`). */
  readonly field: "name" | "name-taken" | "branch" | undefined;
  /** Why the sheet waits (`StageSheetModel.hold`), the setup files' absence aside. */
  readonly hold: string | undefined;
  /** The way on beside `hold` (`setupReread`). */
  readonly again?: SetupReread | undefined;
  readonly stopped: boolean;
}): PlaceSays<StageNotice> {
  const foot = (words: string) => ({ notice: undefined, foot: { kind: "reason", words } }) as const;
  if (input.sending) return { notice: undefined, foot: NONE };
  if (input.refused !== undefined)
    return { notice: undefined, foot: { kind: "refused", words: input.refused } };
  const notice: StageNotice | undefined = input.gitOnly
    ? "git-only"
    : input.findings
      ? "findings"
      : input.limit
        ? "limit"
        : input.setupMissing
          ? "setup-missing"
          : undefined;
  if (notice !== undefined) return { notice, foot: NONE };
  if (input.field === "name-taken") return foot(ADD_STAGE_WORDS.waitsFreeName);
  if (input.field === "name") return foot(ADD_STAGE_WORDS.waitsName);
  if (input.field === "branch") return foot(ADD_STAGE_WORDS.waitsBranch);
  if (input.hold !== undefined)
    return {
      notice: undefined,
      foot: { kind: "reason", words: input.hold, ...(input.again && { again: input.again }) },
    };
  return { notice: undefined, foot: input.stopped ? { kind: "stopped" } : NONE };
}

/** The ways Production goes live: Mate runs it on Zerops, pushes to a repository, or neither. */
export type PutLiveWay = "zerops" | "repository" | "outside";

/**
 * Put live by Mate on Zerops: the notice or the press's line, in one order: on its way,
 * nothing; the steps still ahead of it, nothing more; what HQ found; Zerops' project limit; why it waits; the start's lost answer; a stopped try.
 */
export function putLiveSays(input: {
  readonly sending: boolean;
  /** Steps stand ahead of it (nothing merged, no setup): they say why, and the press moves them. */
  readonly ahead: boolean;
  readonly findings: boolean;
  /** Zerops' project limit stands: a release that makes a project would be refused. */
  readonly limit: boolean;
  readonly hold: string | undefined;
  /** The way on beside `hold` (`setupReread`). */
  readonly again?: SetupReread | undefined;
  /** The start's answer was lost: said beside a press that is the person's again. */
  readonly lost: string | undefined;
  readonly stopped: boolean;
}): PlaceSays<PutLiveNotice> {
  const foot = (words: string) => ({ notice: undefined, foot: { kind: "reason", words } }) as const;
  if (input.sending) return { notice: undefined, foot: NONE };
  if (input.ahead) return { notice: undefined, foot: NONE };
  if (input.findings) return { notice: "findings", foot: NONE };
  if (input.limit) return { notice: "limit", foot: NONE };
  if (input.hold !== undefined)
    return {
      notice: undefined,
      foot: { kind: "reason", words: input.hold, ...(input.again && { again: input.again }) },
    };
  if (input.lost !== undefined)
    return { notice: undefined, foot: { kind: "refused", words: input.lost } };
  return { notice: undefined, foot: input.stopped ? { kind: "stopped" } : NONE };
}
