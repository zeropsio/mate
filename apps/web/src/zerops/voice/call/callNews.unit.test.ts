import { describe, expect, it } from "vite-plus/test";

import { newsOf, NOTHING_TOLD, standsNews, type ToldOfWork } from "./callNews";
import type { WorkMessage, WorkNow, WorkRun } from "./callWork";

const RUN: WorkRun = {
  id: "run-1",
  card: "card-1",
  ordinal: 1,
  on: true,
  since: null,
  end: null,
  answerId: null,
};
const said = (id: string, text: string, more: Partial<WorkMessage> = {}): WorkMessage => ({
  id,
  by: "mate",
  text,
  at: 0,
  closed: true,
  card: "card-1",
  fromCall: false,
  heldBy: null,
  ...more,
});
const work = (messages: ReadonlyArray<WorkMessage>, more: Partial<WorkNow> = {}): WorkNow => ({
  messages,
  runs: [RUN],
  step: null,
  paused: null,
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
  // witness: apps/web/src/zerops/voice/call/callNews.ts | before.step?.kind ?? "thinks" → before.step?.kind
  it("VCH-STEPKNOWN: Each new kind of step is made known without a word aloud, a work's first thought is not", () => {
    const does = (kind: "thinks" | "command", since: number | null = null) =>
      work([ORDER], { step: { kind, since } });
    const pictures = told([
      [1, does("thinks")],
      [2, does("command", 2000)],
      [3, does("command", 3000)],
      [4, does("thinks")],
    ]);
    expect(pictures).toEqual([
      [],
      ["know: The work now: running a command. This replaces what it did before."],
      [],
      ["know: The work now: thinking or writing. This replaces what it did before."],
    ]);
  });

  // witness: apps/web/src/zerops/voice/call/callNews.ts | from === -1 ? [] : now.messages.slice(from) → now.messages
  it("VCH-PAST: An older page read by a scroll up is no news", () => {
    const old = said("old", "Loňský výsledek.");
    const [, scrolled, after] = told([
      [1, work([ORDER, FIRST])],
      [90, work([old, ORDER, FIRST])],
      [170, work([old, ORDER, FIRST, said("second", "Našel jsem to.")])],
    ]);
    expect(scrolled).toEqual([]);
    expect(after).toHaveLength(1);
  });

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

  // witness: apps/web/src/zerops/voice/call/callNews.ts | (ran.get(id) ?? ordinal > latest) → true
  it("VCH-RESULT: The result is told once, as the end of the work", () => {
    const result = said("result", "Nadpis je menší.");
    const [, ended, after] = told([
      [1, work([ORDER, FIRST])],
      [30, work([ORDER, FIRST, result], { runs: [ENDED] })],
      [31, work([ORDER, FIRST, result], { runs: [ENDED] })],
    ]);
    expect(ended).toEqual([expect.stringMatching(/^say: The work ended\..*Nadpis je menší/u)]);
    expect(after).toEqual([]);
  });

  // witness: apps/web/src/zerops/voice/call/callNews.ts | run.id === lastRun(now)?.id && asksAgain(now) → false
  it("VCH-ASKSAGAIN: A work that broke off under its question is told by the question alone, never as failed", () => {
    const broke: WorkRun = { ...RUN, on: false, end: { kind: "crashed", reason: "exit" } as never };
    const waits = {
      kind: "question",
      id: "q2",
      questionId: "0",
      text: "Kterou databázi?",
      choices: [],
      allowText: true,
      optional: false,
    } as const;
    const [, asked] = told([
      [1, work([ORDER, FIRST])],
      [30, work([ORDER, FIRST], { runs: [broke], waits })],
    ]);
    expect(asked).toEqual([
      expect.stringMatching(/^know: Something broke/u),
      expect.stringMatching(/^say: The work asks them and waits.*Kterou databázi/u),
    ]);
  });

  // witness: apps/web/src/zerops/voice/call/callNews.ts | (ran.get(id) ?? ordinal > latest) → (ran.get(id) ?? false)
  it("VCH-BOTHENDS: Two works that ended between two looks are both told, oldest first", () => {
    const result = said("result", "Nadpis je menší.");
    const second = said("second-result", "Tlačítko je pryč.");
    const [, ended] = told([
      [1, work([ORDER, FIRST])],
      [
        30,
        work([ORDER, FIRST, result, second], {
          runs: [ENDED, { ...ENDED, id: "run-2", card: "card-2", ordinal: 2, answerId: second.id }],
        }),
      ],
    ]);
    expect(ended).toEqual([
      expect.stringMatching(/^say: .*Nadpis je menší/u),
      expect.stringMatching(/^say: .*Tlačítko je pryč/u),
    ]);
  });

  // witness: apps/web/src/zerops/voice/call/callNews.ts | result === undefined && answerId !== null → false
  it("VCH-RESULTSEEN: A result the call may not read is said to stand on the screen, never to be missing", () => {
    const [ended] = told([[1, work([ORDER], { runs: [ENDED] })]]);
    expect(ended).toEqual([expect.stringMatching(/^say: .*stands on the screen/u)]);
  });

  // witness: apps/web/src/zerops/voice/call/callNews.ts | before.runs.length === 0 && → false &&
  it("VCH-OLDWORK: Work that ended before the call is not news once it is read", () => {
    const history = [ORDER, said("result", "Nadpis je menší.")];
    const { news } = newsOf(
      work(history, { runs: [] }),
      work(history, { runs: [ENDED] }),
      NOTHING_TOLD,
      { czech: false, at: 0 },
    );
    expect(news).toEqual([]);
  });

  // witness: apps/web/src/zerops/voice/call/callNews.ts | news.push({ kind: "know", over: true, → news.push({ kind: "say", over: true,
  it("VCH-STOPPED: Work its person stopped is known to be over, and never said to them", () => {
    const [ended] = told([
      [
        1,
        work([ORDER], {
          runs: [
            {
              ...ENDED,
              end: { kind: "stopped", by: { kind: "person", subject: "" } },
              answerId: null,
            },
          ],
        }),
      ],
    ]);
    expect(ended).toEqual([expect.stringMatching(/^know: The work was stopped/u)]);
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
      optional: false,
    } as const;
    const [asked, still] = told([
      [1, work([ORDER], { waits })],
      [2, work([ORDER], { waits })],
    ]);
    expect(asked).toEqual([expect.stringMatching(/^say: .*Kam\?.*1 Nahoru \/ 2 Dolů/u)]);
    expect(still).toEqual([]);
    const over = newsOf(work([ORDER], { waits }), work([ORDER], { runs: [ENDED] }), NOTHING_TOLD, {
      czech: false,
      at: 0,
    });
    expect(over.news).toContainEqual(expect.objectContaining({ settled: "request-1" }));
  });

  // witness: apps/web/src/zerops/voice/call/callNews.ts | if (remark !== undefined && saidIn?.on !== false) { → if (remark !== undefined) {
  it("VCH-LATEREMARK: What a work said before it ended is not told as going on, however late it is read", () => {
    const [, stopped, late] = told([
      [1, work([ORDER, FIRST])],
      [70, work([ORDER, FIRST], { runs: [{ ...ENDED, answerId: null }] })],
      [
        71,
        work([ORDER, FIRST, said("note", "Ještě to zkouším.")], {
          runs: [{ ...ENDED, answerId: null }],
        }),
      ],
    ]);
    expect(stopped).toHaveLength(1);
    expect(late).toEqual([]);
  });

  // witness: apps/web/src/zerops/voice/call/callNews.ts | if (waits.optional) → if (false)
  it("VCH-ASKSBESIDE: A question the work does not wait on is asked as one, never as what holds the work", () => {
    const waits = {
      kind: "question",
      id: "request-1",
      questionId: "0",
      text: "Kam?",
      choices: [],
      allowText: true,
      optional: true,
    } as const;
    const [asked] = told([[1, work([ORDER], { waits })]]);
    expect(asked).toEqual([expect.stringMatching(/^say: .*goes on without the answer.*Kam\?/u)]);
  });

  // witness: apps/web/src/zerops/voice/call/callNews.ts | ...(waits === null ? [] : [asking(waits, czech)]), →
  it("VCH-READLATE: Work read only after the call began is known as it stands, and what it waits on is said", () => {
    const waits = { kind: "press", id: "p", words: "Nova wants to run" } as const;
    const news = standsNews(work([ORDER, FIRST], { waits }), { czech: false, at: 0 });
    expect(news.map(({ kind, text }) => `${kind}: ${text}`)).toEqual([
      expect.stringMatching(/^know: .*waiting for them.*Podívám se/u),
      expect.stringMatching(/^say: .*Nova wants to run/u),
    ]);
  });
});
