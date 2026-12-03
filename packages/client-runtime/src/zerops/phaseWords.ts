export const CHECKING_WORD = "Checking";

export const PHASE_WORDS = {
  draft: "Working on",
  preview: "Checked",
  stage: "Merged",
  production: "Live",
} as const;

export const WORK_STATE_WORDS = {
  notStarted: "Not started",
  making: PHASE_WORDS.draft,
  checked: PHASE_WORDS.preview,
  merged: PHASE_WORDS.stage,
  live: PHASE_WORDS.production,
  ended: "Ended",
  unknown: "Work status unavailable",
} as const;

export type WorkState = keyof typeof WORK_STATE_WORDS;

export function knownWorkState(state: string | undefined): WorkState {
  return state !== undefined && Object.hasOwn(WORK_STATE_WORDS, state)
    ? (state as WorkState)
    : "unknown";
}

export function workStateWords(
  state: string | undefined,
  busy: ReadonlyArray<string> = [],
): string {
  if (state === "checked" && busy.includes("preview")) return CHECKING_WORD;
  return WORK_STATE_WORDS[knownWorkState(state)];
}

export function workActivityWords(code: string | undefined, failed = false): string {
  switch (code) {
    case "preview":
      return failed ? "Check failed" : CHECKING_WORD;
    case "stage":
      return failed ? "Stage deploy failed" : "Putting on Stage";
    case "release":
      return failed ? "Release failed" : "Releasing";
    default:
      return "Work status unavailable";
  }
}
