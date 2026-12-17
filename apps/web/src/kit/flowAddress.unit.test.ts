import { expect, it } from "vite-plus/test";

import { pickedStateSrc, stateSwitchOf, type KitFlow } from "./flowAddress.ts";

const flow: KitFlow = {
  id: "design-git",
  title: "Git",
  href: "/design-git.html",
  module: "/src/design/git.flow.tsx",
  states: [
    { id: "default", label: "Coming up", search: "" },
    { id: "busy", label: "Busy", search: "state=busy" },
    { id: "gone", label: "Gone, panel open", search: "state=gone&panel=1" },
  ],
};
const [coming, busy, gone] = flow.states!;

// witness: apps/web/src/kit/flowAddress.ts | new URLSearchParams(search).has(THEME_PARAM) ? flowThemeOf(search) : undefined, → undefined,
it("DH1: Every design page with more than one state offers its state switch, naming the state its address shows whatever its appearance, and a pick opens the picked state's address in the same appearance; a kit frame and a bare capture leave the switch out; breaks: a state a person cannot click to, a pick that drops the page into the other appearance, or a Look capture that shows the switch", () => {
  expect(stateSwitchOf(flow.states, "")).toEqual({ states: flow.states, current: coming });
  expect(stateSwitchOf(flow.states, "?state=busy&theme=dark")?.current).toBe(busy);
  expect(stateSwitchOf(flow.states, "?panel=1&state=gone")?.current).toBe(gone);
  expect(stateSwitchOf(flow.states, "?state=elsewhere")?.current).toBeUndefined();
  expect(stateSwitchOf(flow.states, "?state=busy&kit=frame")).toBeUndefined();
  expect(stateSwitchOf(flow.states, "?state=busy&bare=1")).toBeUndefined();
  expect(stateSwitchOf([coming!], "")).toBeUndefined();
  expect(stateSwitchOf(undefined, "")).toBeUndefined();

  expect(pickedStateSrc(flow, gone!, "?state=busy&theme=dark")).toBe(
    "/design-git.html?state=gone&panel=1&theme=dark",
  );
  expect(pickedStateSrc(flow, coming!, "?state=busy")).toBe("/design-git.html");
});
