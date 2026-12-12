import type {
  HqAutomaticSteps,
  HqDraftMode,
  HqDraftModeValue,
  HqDropDeletesBranch,
  HqNewWorkStart,
} from "@t3tools/shared/hqModes";

const mergesByRule = (mode: HqDraftModeValue) =>
  mode === "accept-and-merge" || mode === "straight-to-main";

/** HQ names every offered choice. Only a change that ends waiting merges needs confirmation. */
export function draftModeRows(
  draftMode: HqDraftMode | undefined,
  automaticSteps: HqAutomaticSteps | undefined,
  newWorkStart?: HqNewWorkStart,
  dropDeletesBranch?: HqDropDeletesBranch,
) {
  if (draftMode === undefined) return undefined;
  const waiting = draftMode.waiting > 0 && mergesByRule(draftMode.value);
  return {
    rows: draftMode.choices.map(({ mode, may, reason }) => ({
      mode,
      chosen: mode === draftMode.value,
      offered: may,
      ...(may || reason === undefined ? {} : { reasonKey: reason }),
      lowering: may && waiting && !mergesByRule(mode),
    })),
    switch:
      automaticSteps === undefined
        ? undefined
        : {
            value: automaticSteps.value,
            offered: automaticSteps.may,
            setBy: automaticSteps.setBy,
          },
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

export type DraftModeRows = NonNullable<ReturnType<typeof draftModeRows>>;

/**
 * How every Mate's drafts start, as one rule a project holds: reading until HQ's modes are first
 * read, unavailable once HQ answered without them, else the chosen mode, changeable only by whoever
 * may change the project's structure while a choice is left to make.
 */
export function draftRule({
  rows,
  settled,
  structure,
}: {
  readonly rows: DraftModeRows | undefined;
  readonly settled: boolean;
  readonly structure: boolean;
}) {
  const chosen = rows?.rows.find(({ chosen }) => chosen);
  if (rows !== undefined && chosen !== undefined) {
    const open =
      rows.newWorkStart !== undefined ||
      rows.rows.some(({ offered, chosen }) => offered && !chosen);
    return { kind: "known", mode: chosen.mode, rows, changeable: structure && open } as const;
  }
  if (settled || rows !== undefined) return { kind: "unavailable" } as const;
  return { kind: "reading" } as const;
}
