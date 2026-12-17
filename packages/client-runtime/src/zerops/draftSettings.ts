import type {
  HqDropDeletesBranch,
  HqNewWorkStart,
  HqPreviewsFollowMain,
} from "@t3tools/shared/hqModes";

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
