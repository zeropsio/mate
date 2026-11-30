import type {
  HqAutomaticSteps,
  HqDraftMode,
  HqDraftModeValue,
  HqNewWorkStart,
} from "@t3tools/shared/hqModes";

const mergesByRule = (mode: HqDraftModeValue) =>
  mode === "accept-and-merge" || mode === "straight-to-main";

/** HQ names every offered choice. Only a change that ends waiting merges needs confirmation. */
export function draftModeRows(
  draftMode: HqDraftMode | undefined,
  automaticSteps: HqAutomaticSteps | undefined,
  newWorkStart?: HqNewWorkStart,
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
  };
}

export type DraftModeRows = NonNullable<ReturnType<typeof draftModeRows>>;
