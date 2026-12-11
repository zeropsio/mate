import { expect, it } from "vite-plus/test";
import type { WorkStep } from "~/zerops/runSteps/steps";
import type { RecordItem, RunStatus } from "./MessagesTimeline.logic";
import { failureStanding, recoveredFailures, workedMeta } from "./runCard.logic";

const step = (key: string, state: WorkStep["state"]): RecordItem => ({
  kind: "step",
  key,
  at: "2026-12-09T10:00:00.000Z",
  step: {
    key,
    kind: "tool",
    words: "Describing the Draft",
    phrase: null,
    code: null,
    script: null,
    codeLines: 0,
    state,
    startedAt: "2026-12-09T10:00:00.000Z",
    endedAt: "2026-12-09T10:00:01.000Z",
    entries: [],
    images: [],
  },
});

const status = (live: boolean, face: RunStatus["face"], atWork = false): RunStatus => ({
  live,
  ...(atWork ? { atWork: true as const } : {}),
  face,
  startedAt: "2026-12-09T10:00:00.000Z",
  endedAt: live ? null : "2026-12-09T10:02:00.000Z",
  waitedMs: 0,
  waitingSince: null,
  worked: true,
});

// witness: apps/web/src/components/chat/runCard.logic.ts |   if (standing === "working") →   if (standing === "never")
it("CS36: A failure in a run still at work stands quiet, its mark saying it failed in no red, and turns red only once the run ended with nothing undoing it; breaks: a refusal the Mate is already acting on reads as an alarm on its card while it works", () => {
  const items = [step("refused", "failed"), step("next", "running")];
  expect(recoveredFailures(items, failureStanding(status(true, "working", true)))).toEqual(
    new Set(["refused"]),
  );
  expect(recoveredFailures(items, failureStanding(status(false, "failed")))).toEqual(new Set());
  expect(recoveredFailures(items, failureStanding(status(true, "paused")))).toEqual(new Set());
});

// witness: apps/web/src/components/chat/runCard.logic.ts | status.followedUp === true ? "followed up" : "answered" → status.followedUp !== true ? "followed up" : "answered"
it('CS-FOLLOWED-UP: A run whose words went to another Mate says it answered that Mate, or followed up where they went as a later follow-up; breaks: the sender\'s line reads "answered Ugo" for a follow-up, unlike the asker\'s "followed up"', () => {
  const ended = status(false, "idle");
  expect(workedMeta({ ...ended, answerTo: "Ugo" })).toMatch(/^answered Ugo · /u);
  expect(workedMeta({ ...ended, answerTo: "Ugo", followedUp: true })).toMatch(
    /^followed up Ugo · /u,
  );
  expect(workedMeta(ended)).not.toMatch(/Ugo/u);
});
