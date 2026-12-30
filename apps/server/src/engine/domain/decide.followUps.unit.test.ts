import { expect, it } from "vite-plus/test";
import { wakeId, type ItemFrom, type MateMessageItem } from "@t3tools/contracts";
import type { Command } from "./command.ts";
import {
  T0,
  atWork,
  fired,
  play,
  prepared,
  r,
  running,
  send,
  signal,
  stop,
  turnEnded,
  withdraw,
} from "../testing/scene.ts";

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

// witness: apps/server/src/engine/domain/itemFrom.ts | from.kind === "mate" || ofTask(from); → from.kind === "mate";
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

// witness: apps/server/src/engine/domain/evolve.ts | const replaces = replacesWork(body, run); → const replaces = !joinsOrder(body.from);
it("ED-COMPACT-PAUSE: A maintenance command during a usage pause keeps the work the agent already started, even after a later message is taken back", () => {
  const resumed = `usage-resume of ${r(1)}`;
  const compact = send("/compact");
  for (const [steps, expected] of [
    [[compact], ["/compact", resumed]],
    [[send("/logout", { maintenance: true })], ["/logout", resumed]],
    [
      [compact, send("later"), withdraw(3)],
      ["/compact", resumed],
    ],
    [
      [compact, send("later")],
      ["/compact", "later"],
    ],
  ] as const) {
    expect(order([...working, limited, ...steps, lifted])).toEqual(expected);
  }
});

// witness: apps/server/src/engine/domain/decide.queue.ts | continuationOff(state, wake) === null → continuationOff(state, wake) !== null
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

/** A Board task's brief, the Mate its person took it onto. */
const brief = (n: number) => send(`Brief ${n}`, { from: { kind: "task", taskId: `t-${n}` } });

// witness: apps/server/src/engine/domain/itemFrom.ts | from.kind === "task" || from.kind === "task-message" → from.kind === "task-message"
it("ED-TASK-JOINS: A second task's brief waits behind the work a limit or a restart cut and never replaces it, while a person's typed message and a Stop end that work; breaks: taking a second task loses the first one's unfinished work", () => {
  const resumed = `usage-resume of ${r(1)}`;
  const continued = `restart-continuation of ${r(1)}`;
  expect(order([...working, limited, brief(2), brief(3), lifted])).toEqual([
    resumed,
    "Brief 2",
    "Brief 3",
  ]);
  expect(order([...working, brief(2), recovered, goesOn])).toEqual([continued, "Brief 2"]);
  expect(order([...working, recovered, brief(2), goesOn])).toEqual([continued, "Brief 2"]);
  expect(order([...working, limited, brief(2), send("Leave it."), lifted])).toEqual([
    "Brief 2",
    "Leave it.",
  ]);
  expect(order([...working, brief(2), stop(), recovered])).toEqual(["Brief 2"]);
});

const change = { appId: "app", repo: "web", number: 5, branch: "b", head: "a".repeat(40) } as const;
const peer = { projectId: "p-b", projectName: "Notes", mateName: "Bee" };
/** A message HQ gave this Mate, sent for `text`. */
const told = (text: string, item: Record<string, unknown>) => ({
  command: send(text, {
    from: { kind: "mate", message: { id: text, ...item } as MateMessageItem } satisfies ItemFrom,
  }),
  by: { kind: "mate", messageId: text, ownerUserId: "ana" } as const,
});
const onChange = (n: number) =>
  told(`On the change ${n}`, { kind: "notice", about: { ...change, commentId: `c-${n}` } });
const clash = told("Clash", {
  kind: "notice",
  about: { ...change, conflict: { version: 1, base: "b".repeat(40), files: [] } },
});
const ask = told("Ask", { kind: "ask", from: peer });
const answer = told("Answer", { kind: "answer", inReplyTo: "sent-1", from: peer });
const check = told("Check", { kind: "notice", about: { ...change, failed: ["build"] } });
const continued = `restart-continuation of ${r(1)}`;
const resumed = `usage-resume of ${r(1)}`;

// witness: apps/server/src/engine/domain/itemFrom.ts | return "commentId" in about || → return
it("ED-BEHIND-CUT: A comment told to a personal Mate, HQ's clash and another Mate's ask wait for the work a limit or a restart cut, in their order; breaks: the second comment is worked first and the first one's answer is lost or comes late", () => {
  expect(order([...working, limited, onChange(1), onChange(2), lifted])).toEqual([
    resumed,
    "On the change 1",
    "On the change 2",
  ]);
  const cut = [...working, onChange(1), clash, ask, onChange(2), recovered];
  expect(play(cut).state.activeRunId).toBeNull();
  expect(order([...cut, goesOn])).toEqual([
    continued,
    "On the change 1",
    "Clash",
    "Ask",
    "On the change 2",
  ]);
});

// witness: apps/server/src/engine/domain/decide.queue.ts | first || waitsBehindCutWork(b.state, id) → first || waitsBehindCutWork(b.state, run)
it("ED-BEHIND-LATE-BOOT: A restart after the limit's reset still lets the cut work go on before the comments that wait; breaks: the boot starts the comment first and the cut answer comes after it", () => {
  const late = { command: recovered, at: T0 + 2 * HOUR };
  const booted = [...working, limited, onChange(1), late];
  expect(play(booted).state.activeRunId).toBeNull();
  expect(order([...booted, fired("usage-resume", r(1), T0 + 2 * HOUR)])).toEqual([
    resumed,
    "On the change 1",
  ]);
});

// witness: apps/server/src/engine/domain/decide.queue.ts | state.queue.find((id) => !waitsBehindCutWork(state, id)) → undefined
it("ED-NEVER-BEHIND: Another Mate's answer and HQ's word on checks reach the Mate as they came, before the cut work and past a comment waiting ahead of them; breaks: the cut work waits for an answer that waits for it", () => {
  for (const word of [answer, check]) {
    const { text } = word.command as { readonly text: string };
    const cut = [...working, onChange(1), word, recovered];
    expect(order(cut)).toEqual([text, "On the change 1"]);
    expect(order([...cut, goesOn])).toEqual([text, continued, "On the change 1"]);
    expect(order([...working, limited, onChange(1), word, lifted])).toEqual([
      text,
      resumed,
      "On the change 1",
    ]);
  }
});

// witness: apps/server/src/engine/domain/decide.queue.ts | ? "a newer person message" → ? null
it("ED-DUE-ENDS: Once the cut work will not go on, refused at the door, stopped, replaced by the person's own message or its wake called off, what waited behind it goes at once; breaks: a comment waits for work that never comes", () => {
  const cut = [...working, onChange(1), recovered];
  const refused = prepared(3, { kind: "failed", refused: true, reason: "Sign in again." });
  expect(play([...cut, goesOn, refused]).state.runs[r(2)]?.state).toBe("admitted");
  expect(play([...cut, goesOn, stop(3)]).state.runs[r(2)]?.state).toBe("admitted");
  expect(play([...working, limited, onChange(1), stop(), lifted]).state.runs[r(2)]?.state).toBe(
    "admitted",
  );
  expect(order([...cut, send("Leave it.")])).toEqual(["On the change 1", "Leave it."]);
  const called = (kind: string): Command => ({
    _tag: "CancelWake",
    wakeId: wakeId("mate" as never, kind, r(1)),
  });
  expect(play([...cut, called("restart-continuation")]).state.runs[r(2)]?.state).toBe("admitted");
  expect(
    play([...working, onChange(1), stop(), turnEnded, recovered]).state.runs[r(2)]?.state,
  ).toBe("admitted");
});

// witness: apps/server/src/engine/domain/decide.wakes.ts | resumesUnheard(b.state, wake) ? "first" : "before-new-work" → resumesUnheard(b.state, wake) ? "first" : undefined
it("ED-BEHIND-ACCOUNT: On another account before the limit's reset the cut work goes on first, then what waited in its order; breaks: the new account starts with the newest ask and the cut work comes last", () => {
  const under = { kind: "engine" } as const;
  const other: Command = {
    _tag: "ProviderUsage",
    usage: { checkedAt: T0 + 1, windows: [], credentialFingerprint: "B" },
  };
  expect(
    order([
      ...working,
      signal({ kind: "usage-limit", resetsAt: T0 + HOUR, credentialFingerprint: "A" }),
      onChange(1),
      onChange(2),
      { command: other, by: under, at: T0 + 1 },
    ]),
  ).toEqual([resumed, "On the change 1", "On the change 2"]);
});

// witness: apps/server/src/engine/domain/decide.effects.ts | from.message.kind === "notice" → from.message.kind !== "notice"
it("ED-NOTICE-HELD: HQ's notice refused for now as its turn comes ends taken back by the engine and the next in line starts, while another Mate's message refused so ends failed and one refused for good says why; breaks: the conversation says the Mate didn't start, or a repair nobody asks for any more holds the queue", () => {
  const forNow = { kind: "failed", refused: true, reason: "HQ waits.", forNow: true } as const;
  const waiting = [...working, clash, onChange(1), turnEnded];
  const { state } = play([...waiting, prepared(2, forNow)]);
  expect(state.runs[r(2)]?.end).toEqual({ kind: "stopped", by: { kind: "engine" } });
  expect(state.activeRunId).toBe(r(3));
  expect(
    play([...working, ask, turnEnded, prepared(2, forNow)]).state.runs[r(2)]?.end,
  ).toMatchObject({ kind: "failed", forNow: true });
  const { forNow: _, ...forGood } = forNow;
  expect(play([...waiting, prepared(2, forGood)]).state.runs[r(2)]?.end).toMatchObject({
    kind: "failed",
  });
});
