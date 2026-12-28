import { expect, it } from "vite-plus/test";

import { frameQuestions } from "./questions";

/** What a question has come to by now: its answer where it has ended, else still open. */
const by = <T>(asked: Promise<T>) => Promise.race([asked, Promise.resolve("open" as const)]);

// witness: apps/web/src/components/zerops/designs/frame/questions.ts |         if (gone) { →         if (false) {
it("FRM-ENDS: Every question to a page's frame ends: the frame's answer where it answers, and where the frame goes before it does, or the question comes after it went (an export asking a page the canvas let go a moment after waking it), its fallback at once; breaks: the export's press stays busy for ever on a page whose frame went", async () => {
  const questions = frameQuestions();
  const sent: number[] = [];
  // Answered by the frame.
  const answered = questions.ask((id) => sent.push(id), null as string | null, {
    read: (answer) => (answer as { page: string }).page,
  });
  questions.answer(sent[0]!, { page: "<html>" });
  // Asked, and the frame goes before it answers; asked after it went.
  const before = questions.ask((id) => sent.push(id), null as string | null);
  questions.end();
  const after = questions.ask((id) => sent.push(id), null as string | null);
  expect(await Promise.all([by(answered), by(before), by(after)])).toEqual(["<html>", null, null]);
  // Its answer coming after all is nobody's.
  expect(questions.answer(sent[1]!, { page: "late" })).toBe(false);
});

// witness: apps/web/src/components/zerops/designs/frame/questions.ts |       for (const one of open.values()) one.send(); →       void open;
it("FRM-AGAIN: A question open when the frame's page begins anew is asked of the new page and answered by it, once; breaks: a press asked of a page that was drawn anew waits for an answer nobody will give, and the press does nothing", async () => {
  const questions = frameQuestions();
  const sent: number[] = [];
  const asked = questions.ask((id) => sent.push(id), [] as ReadonlyArray<string>);
  questions.again();
  expect(sent).toEqual([1, 1]);
  questions.answer(1, ["n2"]);
  expect(await by(asked)).toEqual(["n2"]);
  expect(questions.answer(1, ["n3"])).toBe(false);
});

// witness: apps/web/src/components/zerops/designs/frame/questions.ts |       caughtUp(); →       void caughtUp;
it("FRM-WAITSEND: A question that waits for its page to lay the text the canvas shows ends as the frame goes (the page deleted, or put to rest as its picture, in between); breaks: the act that asked never ends, and every key after it waits its turn behind it, dead until the page is loaded anew", async () => {
  const questions = frameQuestions();
  let answer: unknown = "open";
  void new Promise<void>((resolve) => questions.waits(resolve))
    .then(() => questions.ask(() => undefined, null))
    .then((answered) => (answer = answered));
  questions.end();
  // Each step of the chain is one turn of the microtasks.
  for (let step = 0; step < 6; step++) await Promise.resolve();
  expect(answer).toBe(null);
});
