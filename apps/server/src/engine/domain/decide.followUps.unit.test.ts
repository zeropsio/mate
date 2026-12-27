import { expect, it } from "vite-plus/test";
import type { Command } from "./command.ts";
import { T0, atWork, fired, play, r, running, send, signal, stop } from "../testing/scene.ts";

const HOUR = 60 * 60_000;
const task = { kind: "task", taskId: "t" } as const;
/** A person's comment on the task's change, told to the Mate that works it. */
const comment = (n: number) => ({
  command: send(`Comment ${n}`, {
    from: {
      kind: "task-message",
      taskId: "t",
      message: { id: `comment:${n}`, from: "comment", author: "u-2", text: `Comment ${n}` },
    },
  }),
  by: task,
});
const working = [...running, atWork(1)];
const limited = signal({ kind: "usage-limit", resetsAt: T0 + HOUR });
const lifted = fired("usage-resume", r(1), T0 + HOUR);
const recovered: Command = { _tag: "Recovered", bootId: "boot-2" as never, cutEffects: [] };
const goesOn = fired("restart-continuation", r(1), T0);
/** The run at work, those waiting behind it in their order, and what started each. */
const order = (steps: Parameters<typeof play>[0]) => {
  const { state } = play(steps);
  return [state.activeRunId, ...state.queue].flatMap((id) => {
    const run = id === null ? undefined : state.runs[id];
    if (run === undefined) return [];
    return [run.trigger.kind === "wake" ? `${run.trigger.cause} of ${run.joins}` : run.text];
  });
};

// witness: apps/server/src/engine/domain/evolve.ts | const replaces = body.from.kind !== "mate" && body.from.kind !== "task-message"; → const replaces = body.from.kind !== "mate";
it("ED-FOLLOWUP-LIMIT: Work a usage limit cut goes on at the reset before the follow-ups on the task that wait, whether they came before the limit or after it, while a person's typed message replaces it; breaks: a second comment loses the first one's answer", () => {
  const resumed = `usage-resume of ${r(1)}`;
  expect(order([...working, limited, comment(2), comment(3), lifted])).toEqual([
    resumed,
    "Comment 2",
    "Comment 3",
  ]);
  expect(order([...working, comment(2), limited, comment(3), lifted])).toEqual([
    resumed,
    "Comment 2",
    "Comment 3",
  ]);
  expect(order([...working, limited, send("Leave it."), lifted])).toEqual(["Leave it."]);
});

// witness: apps/server/src/engine/domain/decide.runs.ts | b.state.archived || behindCutWork(b.state); → b.state.archived;
it("ED-FOLLOWUP-RESTART: Work a restart cut goes on before the follow-ups on the task that wait, while a Stop or a person's typed message ends it; breaks: the agent takes the second comment first and never goes back to the first", () => {
  const continued = `restart-continuation of ${r(1)}`;
  expect(order([...working, comment(2), comment(3), recovered])).toEqual([
    "Comment 2",
    "Comment 3",
  ]);
  expect(play([...working, comment(2), comment(3), recovered]).state.activeRunId).toBeNull();
  expect(order([...working, comment(2), comment(3), recovered, goesOn])).toEqual([
    continued,
    "Comment 2",
    "Comment 3",
  ]);
  expect(order([...working, comment(2), recovered, send("Leave it."), goesOn])).toEqual([
    "Comment 2",
    "Leave it.",
  ]);
  expect(order([...working, comment(2), stop(), recovered])).toEqual(["Comment 2"]);
});
