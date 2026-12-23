import { expect, it } from "vite-plus/test";

import { projectPagePill } from "./projectPagePill.logic";
import { pageTrail } from "./system/Crumbs.logic";

// witness: apps/web/src/components/zerops/system/Crumbs.logic.ts |   return here === undefined ? [overview] : [overview, { label: here, to: undefined }]; →   return here === undefined ? [{ ...overview, to: undefined }] : [overview, { label: here, to: undefined }];
it("MN506: A page whose pill names its project, a place's or a change's, trails the page of all projects and its own name with no step for the project, and that page opens even while that name is unread; breaks: the trail over a place names that page as a dead word while the place's name loads", () => {
  expect(pageTrail({ here: "Production" })).toEqual([
    { label: "Projects & Mates", to: { kind: "overview" } },
    { label: "Production", to: undefined },
  ]);
  expect(pageTrail({ here: "#4" })).toEqual([
    { label: "Projects & Mates", to: { kind: "overview" } },
    { label: "#4", to: undefined },
  ]);
  expect(pageTrail({ here: undefined })).toEqual([
    { label: "Projects & Mates", to: { kind: "overview" } },
  ]);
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
