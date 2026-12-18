import type { HqDropDeletesBranch, HqNewWorkStart } from "@t3tools/shared/hqModes";

/**
 * A project's draft settings as HQ holds them for this reader: where new work starts while a change
 * waits to be merged and whether Drop also deletes the GitHub branch. None where HQ sent neither.
 */
export function draftSettingRows(
  newWorkStart: HqNewWorkStart | undefined,
  dropDeletesBranch: HqDropDeletesBranch | undefined,
) {
  if ([newWorkStart, dropDeletesBranch].every((row) => row === undefined)) return undefined;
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
  };
}

export type DraftSettingRows = NonNullable<ReturnType<typeof draftSettingRows>>;
