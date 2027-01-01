import { expect, it } from "vite-plus/test";

import {
  CrewWorld,
  PERSON,
  finish,
  home,
  landIt,
  lead,
  writer,
} from "./testing/crewDecideFixture.ts";
import { crewPieceText, crewPlanText } from "./crewPlanText.ts";

const LONG = "The board holds its place while the pieces fall. ".repeat(40).trim();

/** A crew whose builder landed `landed` pieces and has two more ahead, each with a long card. */
const crewAfter = (landed: number): CrewWorld => {
  const w = new CrewWorld().apply(home(writer("builder"), lead()));
  const piece = (title: string, doneWhen: string) =>
    w.press(
      { _tag: "taskCreate", owner: "builder", title, brief: LONG, doneWhen, dependsOn: [] },
      PERSON,
    );
  for (let number = 1; number <= landed; number += 1) {
    piece(`Level ${number}`, LONG);
    w.start("builder");
    finish(w, "builder");
    landIt(w, number);
    w.advance(60_000);
  }
  piece("The score", `${LONG} The score stays.`);
  w.start("builder");
  piece("The sound", `${LONG} The sound plays.`);
  return w;
};

const planOf = ({ state }: CrewWorld): string => crewPlanText(state, state.applied!);

// witness: apps/server/src/zerops/crew/engine/crewPlanText.ts | .slice(0, LATEST_FINISHED); → ;
it("CD-PLANSIZE: The plan crew_plan answers after a hundred landed pieces is as long as after fifteen, give or take the digits of their numbers, with each piece not finished in full and the finished ones counted, the latest by title; breaks: after days of work the lead cannot read its own plan in one call", () => {
  const plan = planOf(crewAfter(100));
  expect(plan.length - planOf(crewAfter(15)).length).toBeLessThan(40);
  expect(plan).toContain("The score stays.");
  expect(plan).toContain("The sound plays.");
  expect(plan).toContain("Finished: 100, the latest 10 here.");
  expect(plan).toContain("Piece 100 “Level 100”");
  expect(plan).not.toContain("“Level 90”");
});

// witness: apps/server/src/zerops/crew/engine/crewPlanText.ts | ...part("Done when", task.card.doneWhen), →
it("CD-PLANWHOLE: crew_plan with a piece's number answers that piece whole, a finished one too, with its brief, Done when, report and landing, and a number the crew does not have answers none; breaks: what a finished piece was to do can no longer be read", () => {
  const w = new CrewWorld().apply(home(writer("builder"), lead()));
  w.press(
    {
      _tag: "taskCreate",
      owner: "builder",
      title: "The menu",
      brief: "Draw the menu.",
      doneWhen: "The menu opens.",
      dependsOn: [],
    },
    PERSON,
  );
  w.start("builder");
  finish(w, "builder");
  landIt(w, 1);
  const whole = crewPieceText(w.state, 1);
  for (const part of ["Draw the menu.", "The menu opens.", "Done.", "c".repeat(40)]) {
    expect(whole).toContain(part);
  }
  expect(crewPieceText(w.state, 2)).toBeUndefined();
});

// witness: apps/server/src/zerops/crew/engine/crewPlanText.ts | Math.round(100 - fullest.percent) → Math.round(fullest.percent)
it("CD-PLANUSAGE: crew_plan names what each plan the crewmates work on has left, who shares it and when it renews, and leaves out one that reports nothing; breaks: a lead gives its next pieces to crewmates whose plan is nearly gone while others stand idle on a full one, and learns of it when the run stops", () => {
  const w = new CrewWorld().apply(
    home(
      lead(),
      writer("backend"),
      writer("frontend", { login: "codex" }),
      writer("painter", { login: "cursor" }),
    ),
  );
  const renews = Date.parse("2027-01-06T02:00:00.000Z");
  w.tell({
    _tag: "Gauge",
    login: "claudeAgent",
    windows: [
      { percent: 87.4, resetsAt: renews },
      { percent: 20, resetsAt: null },
    ],
  });
  w.tell({ _tag: "Gauge", login: "codex", windows: [{ percent: 38, resetsAt: null }] });
  const plan = planOf(w);
  expect(plan.split("\n").filter((line) => line.includes("% left"))).toEqual([
    "- @lead, @backend: 13% left, renews 2027-01-06T02:00:00.000Z",
    "- @frontend: 62% left",
  ]);
});
