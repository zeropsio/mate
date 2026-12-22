import { describe, expect, it } from "vite-plus/test";

import { newsOf, NOTHING_TOLD, type ToldOfWork } from "./callNews";
import type { WorkMessage, WorkNow, WorkRun } from "./callWork";

const RUN: WorkRun = {
  id: "run-1",
  card: "card-1",
  on: true,
  since: null,
  end: null,
  answerId: null,
};
const said = (id: string, text: string, more: Partial<WorkMessage> = {}): WorkMessage => ({
  id,
  by: "mate",
  text,
  closed: true,
  card: "card-1",
  fromCall: false,
  heldBy: null,
  ...more,
});
const work = (messages: ReadonlyArray<WorkMessage>, more: Partial<WorkNow> = {}): WorkNow => ({
  messages,
  run: RUN,
  openedBy: null,
  paused: null,
  doing: null,
  waits: null,
  ...more,
});
const ORDER = said("order", "Zmenši nadpis.", { by: "person", fromCall: true });
const FIRST = said("first", "Podívám se na tu stránku.");

/** The work's pictures one after another, at their seconds: what the call told at each. */
function told(pictures: ReadonlyArray<readonly [seconds: number, now: WorkNow]>) {
  let before = work([]);
  let known: ToldOfWork = NOTHING_TOLD;
  return pictures.map(([seconds, now]) => {
    const after = newsOf(before, now, known, { czech: false, at: seconds * 1000 });
    before = now;
    known = after.told;
    return after.news.map(({ kind, text }) => `${kind}: ${text}`);
  });
}
const ENDED: WorkRun = { ...RUN, on: false, end: { kind: "completed" }, answerId: "result" };

describe("what a call tells of the work", () => {
  // witness: apps/web/src/zerops/voice/call/callNews.ts | at - next.at >= REMARKS_APART_MS → true
  it("VCH-APART: The first remark after an order is told, the next only once a minute, the others are only known", () => {
    const second = said("second", "Našel jsem to.");
    const third = said("third", "Ještě to zkouším.");
    const [first, soon, later] = told([
      [1, work([ORDER, FIRST])],
      [20, work([ORDER, FIRST, second])],
      [70, work([ORDER, FIRST, second, third])],
    ]);
    expect(first).toEqual([expect.stringMatching(/^say: .*Podívám se/u)]);
    expect(soon).toEqual([expect.stringMatching(/^know: .*Našel jsem/u)]);
    expect(later).toEqual([expect.stringMatching(/^say: .*Ještě to zkouším/u)]);
  });

  // witness: apps/web/src/zerops/voice/call/callNews.ts | !(over && remark.id === now.run?.answerId) → true
  it("VCH-RESULT: The result is told once, as the end of the work", () => {
    const result = said("result", "Nadpis je menší.");
    const [, ended, after] = told([
      [1, work([ORDER, FIRST])],
      [30, work([ORDER, FIRST, result], { run: ENDED })],
      [31, work([ORDER, FIRST, result], { run: ENDED })],
    ]);
    expect(ended).toEqual([expect.stringMatching(/^say: The work ended\..*Nadpis je menší/u)]);
    expect(after).toEqual([]);
  });

  // witness: apps/web/src/zerops/voice/call/callNews.ts | result.id === told.remarkId → false
  it("VCH-NOTTWICE: A result already told as a remark is not read out again", () => {
    const [, ended] = told([
      [1, work([ORDER, FIRST])],
      [5, work([ORDER, FIRST], { run: { ...ENDED, answerId: "first" } })],
    ]);
    expect(ended).toEqual([expect.not.stringContaining("Podívám se")]);
  });

  // witness: apps/web/src/zerops/voice/call/callNews.ts | case "stopped": → case "none" as never:
  it("VCH-STOPPED: Work its person stopped is not told to them", () => {
    const [ended] = told([
      [
        1,
        work([ORDER], {
          run: {
            ...ENDED,
            end: { kind: "stopped", by: { kind: "person", subject: "" } },
            answerId: null,
          },
        }),
      ],
    ]);
    expect(ended).toEqual([]);
  });

  // witness: apps/web/src/zerops/voice/call/callNews.ts | now.waits.id !== before.waits?.id → true
  it("VCH-ASKED: A question is told once, with what may be chosen", () => {
    const waits = {
      kind: "question",
      id: "request-1",
      questionId: "0",
      text: "Kam?",
      choices: [
        { label: "Nahoru", value: "top" },
        { label: "Dolů", value: "bottom" },
      ],
      allowText: true,
    } as const;
    const [asked, still] = told([
      [1, work([ORDER], { waits })],
      [2, work([ORDER], { waits })],
    ]);
    expect(asked).toEqual([expect.stringMatching(/^say: .*Kam\?.*Nahoru \/ Dolů/u)]);
    expect(still).toEqual([]);
  });
});
