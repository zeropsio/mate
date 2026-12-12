import type {
  HqAutomaticSteps,
  HqDraftMode,
  HqDropDeletesBranch,
  HqNewWorkStart,
} from "@t3tools/shared/hqModes";

const draftMode = {
  value: "step-by-step",
  choices: [
    { mode: "step-by-step", may: true },
    { mode: "accept-and-merge", may: true },
    { mode: "changes-by-themselves", may: true },
    { mode: "straight-to-main", may: true },
  ],
  waiting: 0,
  hint: true,
} as const satisfies HqDraftMode;

const automaticSteps = { value: "allowed", may: true } as const satisfies HqAutomaticSteps;
const dropDeletesBranch = { value: false, may: true } as const satisfies HqDropDeletesBranch;
const [step, acceptMerge, changes, straight] = draftMode.choices;

export const newWorkStartLiteral = { value: "ask" } as const satisfies HqNewWorkStart;

/** The application answers shared by the settings flow and the client decisions. */
export const draftModeLiterals = {
  all: { draftMode, automaticSteps, dropDeletesBranch },
  limited: {
    draftMode: {
      ...draftMode,
      choices: [
        step,
        { ...acceptMerge, may: false, reason: "not-merger" },
        changes,
        { ...straight, may: false, reason: "not-merger" },
      ],
    },
    automaticSteps: { ...automaticSteps, may: false },
    dropDeletesBranch: { value: true, may: false, setBy: "owner" },
  },
  off: {
    draftMode: {
      ...draftMode,
      choices: [
        step,
        { ...acceptMerge, may: false, reason: "automatic-off" },
        { ...changes, may: false, reason: "automatic-off" },
        { ...straight, may: false, reason: "automatic-off" },
      ],
    },
    automaticSteps: { value: "off", may: true, setBy: "owner", setAt: "2026-11-28T08:15:00Z" },
  },
  waiting: { draftMode: { ...draftMode, value: "straight-to-main", waiting: 2 }, automaticSteps },
} as const satisfies Record<
  string,
  {
    draftMode: HqDraftMode;
    automaticSteps: HqAutomaticSteps;
    dropDeletesBranch?: HqDropDeletesBranch;
  }
>;
