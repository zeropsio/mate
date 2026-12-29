import { expect, it } from "vite-plus/test";

import { walkQueue } from "./walkQueue";

const step = (at: number, span = 200) => ({ at, span, piece: at });

// witness: apps/web/src/components/zerops/designs/frame/walkQueue.ts |       return { after: Math.max(0, behind), settle: false }; →       return { after: 0, settle: true };
it("FRM-WALKQUEUE: Saves landing within 300 ms are walked one after the other, each waiting for the walk before it, a hand going on with the steps it had left before its next; another hand's walk carries none of them; a change of the person's, or one that would wait too long, has what is drawn stand at once; breaks: three room cards saved in one second stand at once, popped in, the pointer jumping to the last", () => {
  const walks = walkQueue(3000);
  // Opal's first card at 0, drawn until 1000.
  expect(walks.change(0, true)).toEqual({ after: 0, settle: false });
  expect(walks.tell(0, "opal", [step(400), step(800)]).map(({ at }) => at)).toEqual([400, 800]);
  // Her second at 100: after the first, her steps left first.
  const second = walks.change(100, true);
  expect(second).toEqual({ after: 900, settle: false });
  expect(walks.tell(100, "opal", [step(second.after + 400)]).map(({ at }) => at)).toEqual([
    300, 700, 1300,
  ]);
  // Ronan's piece at 200: after both, none of Opal's steps.
  const third = walks.change(200, true);
  expect(third).toEqual({ after: 1400, settle: false });
  expect(walks.tell(200, "ronan", [step(third.after + 400)]).map(({ at }) => at)).toEqual([1800]);
  // The person's own change: all of it stands now.
  expect(walks.change(300, false)).toEqual({ after: 0, settle: true });
  expect(walks.change(400, true)).toEqual({ after: 0, settle: false });
  walks.tell(400, "opal", [step(5000)]);
  expect(walks.change(500, true).settle).toBe(true);
});
