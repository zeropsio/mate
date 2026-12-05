import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { stateElement } from "~/design/mount";
import access from "~/design/settings-access.flow";

// witness: apps/web/src/components/settingsNext/access/access.logic.ts | changeConcerns(change, scope), → (changeConcerns(change, scope) || change.state === "waiting"),
it("SNX1: Project Settings exposes the recovery presses HQ offers on access changes for this project only.", () => {
  const html = renderToStaticMarkup(stateElement(access, "recovery"));
  const presses = [...html.matchAll(/<button\b[^>]*>([^<]+)<\/button>/g)].map((press) => press[1]);
  expect(presses).toEqual(["Continue", "Delete"]);
});
