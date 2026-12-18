import type { HqDropDeletesBranch, HqNewWorkStart } from "@t3tools/shared/hqModes";

export const newWorkStartLiteral = { value: "ask" } as const satisfies HqNewWorkStart;

/** The application's draft settings shared by the settings flow and the client decisions. */
export const draftSettingLiterals = {
  all: {
    newWorkStart: newWorkStartLiteral,
    dropDeletesBranch: { value: false, may: true },
  },
  limited: {
    newWorkStart: newWorkStartLiteral,
    dropDeletesBranch: { value: true, may: false, setBy: "owner" },
  },
} as const satisfies Record<
  string,
  {
    newWorkStart: HqNewWorkStart;
    dropDeletesBranch: HqDropDeletesBranch;
  }
>;
