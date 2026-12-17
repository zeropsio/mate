import type {
  HqDropDeletesBranch,
  HqNewWorkStart,
  HqPreviewsFollowMain,
} from "@t3tools/shared/hqModes";
import type { HqChange } from "@t3tools/shared/hqChanges";

import { countWords, oneOrMany } from "@t3tools/shared/listWords";

import { copyStanding } from "./work/workStep.ts";

/**
 * A project's draft settings as HQ holds them for this reader: where new work starts while a change
 * waits to be merged, whether Drop also deletes the GitHub branch, and whether accepted changes'
 * Previews follow main. None where HQ sent none of them.
 */
export function draftSettingRows(
  newWorkStart: HqNewWorkStart | undefined,
  dropDeletesBranch: HqDropDeletesBranch | undefined,
  previewsFollowMain?: HqPreviewsFollowMain | undefined,
) {
  if ([newWorkStart, dropDeletesBranch, previewsFollowMain].every((row) => row === undefined))
    return undefined;
  return {
    newWorkStart: newWorkStart?.value,
    /** Whether a person's Drop also deletes the GitHub branch: HQ's setting, changeable where HQ offers it. */
    dropBranch:
      dropDeletesBranch === undefined
        ? undefined
        : {
            deletes: dropDeletesBranch.value,
            offered: dropDeletesBranch.may,
            line: [
              dropDeletesBranch.value
                ? "A dropped change's pull request closes and its branch on GitHub is deleted."
                : "A dropped change's pull request closes; its branch on GitHub stays.",
              ...(dropDeletesBranch.may
                ? []
                : ["Only the organization's Owner and Admins change this."]),
            ].join(" "),
          },
    /** Whether an accepted change's Preview is built again by itself when main moves (HQ's setting, off by default). */
    previews:
      previewsFollowMain === undefined
        ? undefined
        : {
            follows: previewsFollowMain.value,
            offered: previewsFollowMain.may,
            line: [
              previewsFollowMain.value
                ? "When main moves, every accepted change’s Preview is built again on it by itself: one build per accepted change each time."
                : "When main moves, an accepted change shows Behind main until someone updates its Preview. On, each move costs one build per accepted change.",
              ...(previewsFollowMain.may
                ? []
                : ["Only the organization's Owner and Admins change this."]),
            ].join(" "),
          },
  };
}

export type DraftSettingRows = NonNullable<ReturnType<typeof draftSettingRows>>;

/** An open change as the app's list holds it, enough to say whether its Preview is behind main. */
export interface PreviewCandidate {
  readonly number: number;
  readonly standing?: HqChange["standing"] | undefined;
  readonly may?: ReadonlyArray<string> | undefined;
  readonly acceptedVersion?: { readonly number: number } | undefined;
}

/**
 * Turning "Keep Previews on today's main" on: the accepted changes whose Preview is Behind main and
 * which this reader may update, each with the version its Update builds again, and the question
 * asked about them. None where no accepted change is behind: the setting turns on without asking.
 */
export function followMainAsk(changes: ReadonlyArray<PreviewCandidate>) {
  const behind = changes.flatMap((change) =>
    copyStanding(change).behind !== undefined &&
    change.may?.includes("rebuild") === true &&
    change.acceptedVersion !== undefined
      ? [{ number: change.number, expectedVersion: change.acceptedVersion.number }]
      : [],
  );
  if (behind.length === 0) return undefined;
  const count = behind.length;
  return {
    behind,
    title: `${countWords(count, "accepted change")} ${oneOrMany(count, "is", "are")} behind main. Update ${oneOrMany(count, "its Preview", "their Previews")} now?`,
    description: oneOrMany(
      count,
      "Its Preview is built again on today's main. Not now leaves it for main's next move.",
      "Each Preview is built again on today's main, one build per change. Not now leaves them for main's next move.",
    ),
    confirm: "Update all",
    cancel: "Not now",
    /** Said under the setting while HQ takes the updates. */
    working: `Updating ${oneOrMany(count, "the Preview", countWords(count, "Preview"))}…`,
  } as const;
}

export type FollowMainAsk = NonNullable<ReturnType<typeof followMainAsk>>;
