import { expect, it } from "vite-plus/test";

import type { Command } from "./command.ts";
import {
  ended,
  fired,
  opened,
  play,
  prepared,
  r,
  running,
  send,
  sent,
  signal,
  stop,
  T,
  T0,
} from "../testing/scene.ts";

const GOOD = '{"title":"Opening hours","goal":"Show the hours."}';
/** A quotation mark not escaped, as Haiku wrote it. */
const BAD = '{"title":"Opening hours","goal":"Show "open" now."}';
const fence = (json: string, kind = "crew-run") =>
  `The crew can take it.\n\n\`\`\`${kind}\n${json}\n\`\`\``;
let answers = 0;
const answered = (run: number, text: string, extra: object = {}): Command =>
  signal({
    kind: "item-closed",
    turn: T(run),
    key: `answer-${(answers += 1)}`,
    body: { kind: "note", text, streaming: false, answer: false },
    ...extra,
  } as never);
const noteFired = fired("card-undrawn", "note", T0);
const woken = (run: number) => [noteFired, prepared(run), opened(run), sent(run)];
const sendText = (scene: ReturnType<typeof play>) =>
  scene.effects.flatMap((effect) =>
    effect.kind === "provider.send" ? [(effect.payload as { text: string }).text] : [],
  );
const undrawn = (scene: ReturnType<typeof play>) =>
  Object.values(scene.state.wakes).filter((wake) => wake.kind === "card-undrawn");

// witness: apps/server/src/engine/domain/decide.signals.ts | signal.detail ?? signal.body.text → signal.body.text
it("ED-CARDUNDRAWN: A card of any kind whose JSON does not read tells the agent why as its turn ends, in one turn of its own on the same run's card, read from the answer's whole text; a card that draws, a helper's words and a fence shown inside another tell nothing; breaks: the person waits for a card nobody draws", () => {
  for (const kind of ["crew-ask", "crew-run", "schedule-ask", "picture-ask"]) {
    const steps = [...running, answered(1, fence(BAD, kind))];
    expect(undrawn(play(steps))).toMatchObject([{ dueAt: Number.MAX_SAFE_INTEGER, joins: r(1) }]);
    expect(undrawn(play([...steps, ended(1)]))).toMatchObject([{ dueAt: T0 }]);
    const again = play([...steps, ended(1), noteFired, prepared(2)]);
    expect(again.state.runs[r(2)]).toMatchObject({
      joins: r(1),
      trigger: { kind: "wake", cause: "card-undrawn" },
    });
    expect(sendText(again)).toEqual([expect.stringContaining(`your ${kind} fence did not read`)]);
    expect(sendText(again)).toEqual([expect.stringMatching(/position \d+.*Draw it again now/su)]);
  }
  const cut = answered(1, "The crew can take it.", { detail: fence(BAD) });
  expect(undrawn(play([...running, cut, ended(1)]))).toHaveLength(1);

  for (const told of [
    answered(1, fence(GOOD)),
    answered(1, fence(BAD), { by: { kind: "helper", work: "w1" } }),
    answered(1, `\`\`\`\`md\n${fence(BAD)}\n\`\`\`\``),
    answered(1, "```json\n{\n```"),
  ])
    expect(undrawn(play([...running, told, ended(1)]))).toEqual([]);
});

// witness: apps/server/src/engine/domain/decide.cards.ts | if (undrawn.length === 0) return forgetUndrawn(b, "the card was drawn"); → if (undrawn.length === 0) return;
it("ED-CARDMENDED: A card the agent draws again in the same turn, or a person's Stop, leaves nothing to tell, and a person's message already waiting carries the note instead of a turn of its own; breaks: the same card is drawn twice, or the agent works on after a Stop", () => {
  const failed = [...running, answered(1, fence(BAD))];
  expect(undrawn(play([...failed, answered(1, fence(GOOD)), ended(1)]))).toEqual([]);
  expect(undrawn(play([...failed, stop(), ended(1)]))).toEqual([]);

  const steps = [...failed, send("make it blue"), ended(1), prepared(2)];
  expect(sendText(play(steps))).toEqual([
    expect.stringMatching(/did not read.*\n\nmake it blue$/su),
  ]);
  expect(undrawn(play([...steps, sent(2)]))).toEqual([]);
});

// witness: apps/server/src/engine/domain/decide.cards.ts | if (before > REDRAWS) return; → if (before > REDRAWS + 100) return;
it("ED-CARDGIVENUP: A card that fails again and again is asked for twice more, then said in words, then never again; breaks: a Mate that cannot write the card spends the person's limit on it without end", () => {
  const steps = [...running, answered(1, fence(BAD)), ended(1)];
  const texts: string[] = [];
  for (const run of [2, 3, 4]) {
    texts.push(...sendText(play([...steps, noteFired, prepared(run)])));
    steps.push(...woken(run), answered(run, fence(BAD)), ended(run));
  }
  expect(texts.map((text) => /Draw it again now|draw no card/u.exec(text)?.[0])).toEqual([
    "Draw it again now",
    "Draw it again now",
    "draw no card",
  ]);
  expect(undrawn(play(steps))).toEqual([]);
});
