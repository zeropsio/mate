import { expect, it } from "vite-plus/test";

import { openedFrom } from "./projectClose";

// witness: apps/web/src/components/settingsNext/projectClose.ts | return last !== null && index >= last.index ? last.from : index - 1; → return index - 1;
it("MN-PROJECTCLOSE: Close on a project's page leads to the page it was opened from, past the tabs opened on it since; breaks: Close on the project's Access tab lands on its Overview, or a project opened from a link closes to nowhere", () => {
  const chatThenProject = openedFrom(4, undefined, null);
  const itsTab = openedFrom(5, undefined, { index: 4, from: chatThenProject });
  expect({
    chatThenProject,
    itsTab,
    replaced: openedFrom(5, undefined, { index: 5, from: itsTab }),
    backFromTheBoard: openedFrom(5, itsTab, null),
    fromALink: openedFrom(0, undefined, null),
  }).toEqual({ chatThenProject: 3, itsTab: 3, replaced: 3, backFromTheBoard: 3, fromALink: -1 });
});
