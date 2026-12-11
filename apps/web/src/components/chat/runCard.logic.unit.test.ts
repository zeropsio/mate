import { expect, it } from "vite-plus/test";
import { stepOf, type WorkStep } from "~/zerops/runSteps/steps";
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

// witness: apps/web/src/components/chat/runCard.logic.ts |   if (status.face === "brokeOff") return `broke off after ${took}`; →   if (status.face === "failed") return `broke off after ${took}`;
it("CS-ENDED-ONCE: A run that is over says on its line how it ended, once: broken off by an error, never stopped, and stopped by whoever pressed Stop, the person reading or the owner they read along with; breaks: a run an error ended reads stopped beside its failure", () => {
  const ended = status(false, "idle");
  const brokeOff = { entryId: null, reason: null, next: null };
  expect(workedMeta({ ...ended, face: "brokeOff", brokeOff })).toBe("broke off after 2m");
  expect(
    workedMeta({ ...ended, face: "brokeOff", brokeOff: { ...brokeOff, beforeStart: true } }),
  ).toBe("didn't start");
  expect(workedMeta({ ...ended, face: "stopped", stoppedBy: "person" })).toBe(
    "stopped by you after 2m",
  );
  expect(workedMeta({ ...ended, face: "stopped", stoppedBy: "person" }, "Ada")).toBe(
    "stopped by Ada after 2m",
  );
  expect(workedMeta({ ...ended, face: "stopped" })).toBe("stopped after 2m");
});

// witness: apps/web/src/components/chat/runCard.logic.ts |   return !status.live && !status.worked && status.wrote !== true; →   return !status.live && !status.worked;
it("CS-SAID-NOTHING: A run over that made no call and wrote nothing says it wrote nothing, and a run that wrote or worked says what its time went to; breaks: a run that answered in words reads as one that wrote nothing", () => {
  const ended = { ...status(false, "idle"), worked: false };
  expect(workedMeta(ended)).toBe("thought 2m and wrote nothing");
  expect(workedMeta({ ...ended, wrote: true })).toBe("wrote 2m");
  expect(workedMeta({ ...ended, worked: true })).toBe("worked 2m");
});

// witness: apps/web/src/zerops/runSteps/steps.ts |   const plainCommand = described === null && code !== null ? commandWords(code, running) : null; →   const plainCommand = null;
it("CS-COMMANDTITLE: A command its agent described nothing of (Codex, Grok) is titled in words by the program it runs, its code kept behind the title as a described command's is; breaks: the step's title is the raw shell line, globs and paths", () => {
  const command = (raw: string) =>
    stepOf(
      {
        id: raw,
        createdAt: "2026-12-11T18:32:00.000Z",
        label: "Ran command",
        tone: "tool",
        itemType: "command_execution",
        command: raw,
        toolLifecycleStatus: "completed",
      },
      undefined,
      false,
    );
  const said = (raw: string) => {
    const { words, code } = command(raw);
    return { words, code };
  };
  expect(said("sed -n '184,191p' /var/www/appdev/client/index.html")).toEqual({
    words: "Read index.html",
    code: "sed -n '184,191p' /var/www/appdev/client/index.html",
  });
  expect(said("zcp git appdev status --short && zcp git appdev fetch origin").words).toBe(
    "Used git",
  );
  expect(said("rg -n 'Codex e2e' client").words).toBe("Searched the code");
  expect(said("bun test").words).toBe("Ran a command");
});
