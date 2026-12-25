import { expect, it } from "vite-plus/test";

import { frameQuestions } from "./questions";

/** What a question has come to by now: its answer, or still open. */
const by = <T>(asked: Promise<T>) =>
  Promise.race([asked, new Promise<"open">((done) => setTimeout(() => done("open"), 0))]);

// witness: apps/web/src/components/zerops/designs/frame/questions.ts |         if (gone) { →         if (false) {
it("CNV-FRAMEENDS: Every question to a page's frame ends: the frame's answer where it answers, and where the frame goes before it does, or the question comes after it went (an export asking a page the canvas let go a moment after waking it), its fallback at once; breaks: the export's press stays busy for ever on a page whose frame went", async () => {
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
