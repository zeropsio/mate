import { expect, it } from "vite-plus/test";

import { missingStageRow } from "./project/projectPage.logic";
import { projectPagePill } from "./projectPagePill.logic";
import { pageTrail } from "./system/Crumbs.logic";

// witness: apps/web/src/components/zerops/system/Crumbs.logic.ts |   return here === undefined ? [overview] : [overview, { label: here, to: undefined }]; →   return here === undefined ? [{ ...overview, to: undefined }] : [overview, { label: here, to: undefined }];
it("MN506: A page whose pill names its project, a place's or a change's, trails Overview and the page's own name with no step for the project, and Overview opens even while that name is unread; breaks: the trail over a place says Overview as a dead word while the place's name loads", () => {
  expect(pageTrail({ here: "Production" })).toEqual([
    { label: "Overview", to: { kind: "overview" } },
    { label: "Production", to: undefined },
  ]);
  expect(pageTrail({ here: "#4" })).toEqual([
    { label: "Overview", to: { kind: "overview" } },
    { label: "#4", to: undefined },
  ]);
  expect(pageTrail({ here: undefined })).toEqual([{ label: "Overview", to: { kind: "overview" } }]);
});

// witness: apps/web/src/components/zerops/projectPagePill.logic.ts |   place: null, →   place: "project",
it("MN507: A place's page and a change's page stand the project's pill on none of its levels, so its Mate and project parts each go there; breaks: a place's page lights the project part and its press stays there instead of going to the project's page", () => {
  const dag = { name: "Dag" };
  for (const page of ["place", "change"] as const) {
    expect(projectPagePill(page, dag).here).toBe(null);
    expect(projectPagePill(page, undefined).here).toBe(null);
  }
});

// witness: apps/web/src/components/zerops/projectPagePill.logic.ts |   return current === undefined ? { bar: "project", here } : { bar: "mate", current, here }; →   return current !== undefined ? { bar: "project", here } : { bar: "mate", current: current as M, here };
it("MN508: A place's or a change's page with no current Mate stands the project's own pill with no Mate part, and with one stands that Mate's pill; breaks: the person's last Mate is dropped from the pill over a place, or a reader arriving by a link sees a Mate part nobody chose", () => {
  const dag = { name: "Dag" };
  const barOf = (answer: ReturnType<typeof projectPagePill<typeof dag>>) =>
    answer.bar === "mate" ? { bar: answer.bar, current: answer.current } : { bar: answer.bar };
  for (const page of ["place", "change"] as const) {
    expect(barOf(projectPagePill<typeof dag>(page, undefined))).toEqual({ bar: "project" });
    expect(barOf(projectPagePill(page, dag))).toEqual({ bar: "mate", current: dag });
  }
});

const site = (mark: "running" | "failed") => ({
  place: "main" as const,
  changed: [{ key: "appstage", name: "app", mark }],
  unchanged: [],
});
const mate = (mark: "running" | "failed") => ({
  mateProjectId: "lark",
  name: "Lark",
  runs: true,
  sites: site(mark),
  failure: mark === "failed" ? { parts: ["app"] } : undefined,
});
const nextRelease = (
  mates: ReadonlyArray<ReturnType<typeof mate>>,
  reading = false,
): Parameters<typeof missingStageRow>[0]["nextRelease"] => ({
  standing: undefined,
  where: { kind: "mates", reading, mates },
});
const words = { name: "stage", adding: false, settingUp: "setting up", isFor: "for" };

// witness: apps/web/src/components/zerops/project/projectPage.logic.ts |   if (mates.length === 0) →   if (mates.length === 0 || mates.every((mate) => mate.failure === undefined))
it("MN-STAGE-MAIN: A project with no Stage whose Mates' main's previews run the next release names that row Next release, with their tiles and no Add stage; with none it offers Add stage, and one that did not build is said as trouble; breaks: the page offers Add stage while the Mate tells the person the app runs on its stage", () => {
  expect(missingStageRow({ ...words, nextRelease: nextRelease([mate("running")]) })).toMatchObject({
    add: false,
    mates: [{ name: "Lark" }],
    line: { name: "Next release", dot: "running", trouble: false },
  });
  expect(missingStageRow({ ...words, nextRelease: nextRelease([]) })).toMatchObject({
    add: true,
    mates: [],
  });
  expect(missingStageRow({ ...words, nextRelease: nextRelease([mate("failed")]) })).toMatchObject({
    add: false,
    line: { dot: "failed", trouble: true, words: ["app didn't build"] },
  });
});

// witness: apps/web/src/components/zerops/project/projectPage.logic.ts |       add: where.kind === "mates" && !where.reading, →       add: where.kind === "mates",
it("MN-STAGE-UNREAD: A project with no Stage whose Mate's runs report is unread offers no Add stage on its stage row, since no main's preview known is not none; breaks: an unlinked Mate's project offers Add stage while its main's preview may run", () => {
  const row = missingStageRow({ ...words, nextRelease: nextRelease([], true) });
  expect(row).toMatchObject({ add: false, mates: [], line: { dot: "none", trouble: false } });
});
