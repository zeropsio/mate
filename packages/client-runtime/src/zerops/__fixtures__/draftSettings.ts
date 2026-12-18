import type {
  HqDropDeletesBranch,
  HqNewWorkStart,
  HqPreviewsFollowMain,
} from "@t3tools/shared/hqModes";

export const newWorkStartLiteral = { value: "ask" } as const satisfies HqNewWorkStart;

/** The application's draft settings shared by the settings flow and the client decisions. */
export const draftSettingLiterals = {
  all: {
    newWorkStart: newWorkStartLiteral,
    dropDeletesBranch: { value: false, may: true },
    previewsFollowMain: { value: false, may: true },
  },
  following: {
    newWorkStart: newWorkStartLiteral,
    dropDeletesBranch: { value: false, may: true },
    previewsFollowMain: { value: true, may: true, setBy: "owner" },
  },
  limited: {
    newWorkStart: newWorkStartLiteral,
    dropDeletesBranch: { value: true, may: false, setBy: "owner" },
    previewsFollowMain: { value: false, may: false },
  },
} as const satisfies Record<
  string,
  {
    newWorkStart: HqNewWorkStart;
    dropDeletesBranch: HqDropDeletesBranch;
    previewsFollowMain: HqPreviewsFollowMain;
  }
>;
