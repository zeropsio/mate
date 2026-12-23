import { expect, it } from "vite-plus/test";

import { nearReads } from "./nearApplications";

/** The reads of a page, and the time that passes on it. */
function page() {
  let time = 0;
  let timers: ReadonlyArray<{ readonly at: number; readonly run: () => void }> = [];
  const near = nearReads(
    (ms, run) => {
      const timer = { at: time + ms, run };
      timers = [...timers, timer];
      return () => {
        timers = timers.filter((each) => each !== timer);
      };
    },
    () => time,
  );
  const pass = (ms: number) => {
    time += ms;
    const due = timers.filter(({ at }) => at <= time);
    timers = timers.filter(({ at }) => at > time);
    for (const { run } of due) run();
  };
  return { hold: (...ids: ReadonlyArray<string>) => near.hold(ids), asked: near.batches, pass };
}

// witness: apps/web/src/zerops/nearApplications.ts | waiting.delete(id); → void id;
it("CDS-NEAR-CALM: What a page first draws is asked at once as one batch, and an application a scroll only passes is never asked; breaks: a fast scroll through a big organization reads every project it passes", () => {
  const { hold, asked, pass } = page();
  hold("b", "a");
  pass(0);
  expect(asked()).toEqual([["a", "b"]]);
  const passed = hold("passed");
  pass(60);
  passed();
  hold("stays");
  pass(100);
  expect(asked()).toEqual([["a", "b"], ["stays"]]);
});

// witness: apps/web/src/zerops/nearApplications.ts | || batches.some((batch) => batch.includes(id))) → )
it("CDS-NEAR-ONE-READ: A menu row and a card of one application share its read, which goes on until both let go; breaks: a project on both is read twice, or its card forgets what runs once the menu closes", () => {
  const { hold, asked, pass } = page();
  const row = hold("a");
  pass(0);
  const card = hold("a");
  pass(100);
  expect(asked()).toEqual([["a"]]);
  row();
  pass(1_000);
  expect(asked()).toEqual([["a"]]);
  card();
  pass(1_000);
  expect(asked()).toEqual([]);
});
