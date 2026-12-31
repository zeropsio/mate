import { crewSnapshotFixture } from "@t3tools/client-runtime/zerops/crew/testing/fixtures";
import type { CrewAttention, CrewCommand, CrewSnapshot, CrewTask } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { type CrewCommandPress, crewCommandKey, crewPressState } from "./crewAct";
import { crewPressAttempt } from "./useCrewCommand";

const FIXTURE = crewSnapshotFixture();
const PLAN = new Set(["task-12", "task-13"]);

/** The crew's record with the plan's rows in `state`. */
const recordWith = (state: CrewTask["state"]): CrewSnapshot => ({
  ...FIXTURE,
  board: {
    tasks: FIXTURE.board.tasks.map((task) => (PLAN.has(task.id) ? { ...task, state } : task)),
  },
});

const pressOf = (command: CrewCommand, taken: boolean): CrewCommandPress => ({
  key: crewCommandKey(command),
  command,
  seen: null,
  pressedAt: 1_000,
  taken,
  failure: null,
});

const accept: CrewCommand = { _tag: "planAccept", taskIds: ["task-12", "task-13"] };

/** The press's stage on the record, or `ended` once it no longer stands. */
const stageOf = (press: CrewCommandPress, record: CrewSnapshot) =>
  crewPressState(press, record)?.stage ?? "ended";

// witness: apps/web/src/zerops/crew/crewAct.ts |   if (press.taken && crewPressShown(press.command, press.seen, snapshot)) return null; →   if (press.taken) return null;
it("CW-PLAN-ACCEPT-HELD: A plan's Accept stays under way from the press through the crew's answer until the crew's record shows its plan taken, then ends, with no other state between; a press of any other command ends on the answer; breaks: the card draws the plan and its Accept again between the answer and the feed, a flash before the work", () => {
  const proposed = recordWith("proposed");
  const queued = recordWith("queued");
  const resume: CrewCommand = { _tag: "resume", runId: "run-1" };
  expect([
    stageOf(pressOf(accept, false), proposed),
    stageOf(pressOf(accept, true), proposed),
    stageOf(pressOf(accept, true), queued),
    stageOf(pressOf(resume, true), proposed),
  ]).toEqual(["working", "working", "ended", "ended"]);
});

// witness: apps/web/src/zerops/crew/crewAct.ts |       return starting?.run !== command.runId && !(run?.id === command.runId && crewRunActive(run)); →       return true;
it("CW-STOP-HELD: A Stop stays under way from the press through the crew's answer until the crew's record shows that run stopped, one still starting alike, then ends; breaks: a stopped crew's card says it is at work again for the second between the answer and the feed", () => {
  const { starting: _none, ...rest } = FIXTURE;
  const run = FIXTURE.run!;
  const stop: CrewCommand = { _tag: "stop", runId: run.id };
  const running: CrewSnapshot = { ...rest, run: { ...run, state: "running" } };
  const stopped: CrewSnapshot = { ...rest, run: { ...run, state: "stopped" } };
  const startsYet: CrewSnapshot = { ...rest, run: null, starting: { run: run.id, waiting: 1 } };
  expect([
    stageOf(pressOf(stop, false), running),
    stageOf(pressOf(stop, true), running),
    stageOf(pressOf(stop, true), startsYet),
    stageOf(pressOf(stop, true), stopped),
  ]).toEqual(["working", "working", "working", "ended"]);
});

/** The lead's own question, as the crew's record says it, asked at `at`. */
const leadAsks = (at: string): CrewAttention => ({
  id: "question:lead",
  kind: "question",
  handle: "lead",
  taskId: null,
  text: "Do you accept the plan?",
  choices: ["Accept plan", "Drop plan"],
  paths: [],
  host: null,
  at,
});

const recordAsking = (...rows: ReadonlyArray<CrewAttention>): CrewSnapshot => ({
  ...FIXTURE,
  attention: rows,
});

const answerOn = (seen: CrewSnapshot, taken: boolean): CrewCommandPress => ({
  ...pressOf({ _tag: "answer", handle: "lead", taskId: null, text: "Accept plan" }, taken),
  seen,
});

// witness: apps/web/src/zerops/crew/crewAct.ts |       if (asked === undefined) return true; →       if (asked !== undefined) return true;
it("CW-ANSWER-HELD: An answer to a crewmate's question stays under way from the press through the crew's answer until the question it answered no longer stands in the crew's record, then ends; breaks: the card draws the question and its choices again between the answer and the feed, as if the answer went nowhere", () => {
  const asked = recordAsking(leadAsks("2026-09-27T09:54:00.000Z"));
  expect([
    stageOf(answerOn(asked, false), asked),
    stageOf(answerOn(asked, true), asked),
    stageOf(answerOn(asked, true), recordAsking()),
  ]).toEqual(["working", "working", "ended"]);
});

// witness: apps/web/src/zerops/crew/crewAct.ts |       return !snapshot.attention.some((row) => row.id === asked.id && row.at === asked.at); →       return !snapshot.attention.some((row) => row.id === asked.id);
it("CW-ANSWER-NEXT-QUESTION: An answer ends once the question it answered is gone even where the same crewmate already asks its next one, which the reader answers in turn; breaks: the lead's next question holds the answer under way for good and every press of the crew with it", () => {
  const asked = recordAsking(leadAsks("2026-09-27T09:54:00.000Z"));
  const askedAgain = recordAsking(leadAsks("2026-09-27T09:58:00.000Z"));
  expect(stageOf(answerOn(asked, true), askedAgain)).toBe("ended");
});

// witness: apps/web/src/zerops/crew/useCrewCommand.ts | MAKES_NEW.has(input._tag) ? held : null, → null,
it("CW-PRESSONCE: A lost answer keeps the press: the same words pressed again go under the same name, other words and a press that only moves the crew's state under a new one; breaks: the crew does the same thing twice, or takes a new Pause for an old one", () => {
  let minted = 0;
  const attempt = (held: Parameters<typeof crewPressAttempt>[0], command: CrewCommand) =>
    crewPressAttempt(held, { ...command, crewId: "crew" }, () => `press-${++minted}`);
  const tell = { _tag: "tell" as const, text: "Add a footer", mentions: [] };
  const lost = attempt(null, tell);
  expect(attempt(lost, { ...tell }).id).toBe(lost.id);
  expect(attempt(lost, { ...tell, text: "Add a header" }).id).not.toBe(lost.id);
  const pause: CrewCommand = { _tag: "pause", runId: "run-1" };
  const paused = attempt(null, pause);
  expect(attempt(paused, pause).id).not.toBe(paused.id);
});
