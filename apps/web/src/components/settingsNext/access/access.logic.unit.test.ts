// @vitest-environment happy-dom

import {
  harbor,
  otherProject,
  waiting,
} from "@t3tools/client-runtime/data/projections/project/__fixtures__/projectAccess";
import { projectAccessOf } from "@t3tools/client-runtime/data/projectAccess";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { AccessView } from "./AccessView";
import { stateElement } from "~/design/mount";
import access from "~/design/project-access.flow";
import { accessRecovery } from "~/design/project-access.fixtures";

// witness: apps/web/src/components/settingsNext/access/AccessView.tsx |   const word = busy ? "Saving…" : person !== null && face.pending ? "Invited" : note; →   const word = person !== null && face.pending ? "Invited" : note;
it("SNX-ACCESS-WAIT: While a person's access change waits, only their chip says it is saving.", () => {
  const page = document.createElement("div");
  page.innerHTML = renderToStaticMarkup(stateElement(access, "recovery"));
  const target = accessRecovery.access.changes[0]?.operation.userId;
  const { people } = accessRecovery.access;
  if (people.kind !== "ready" || target == null) throw new Error("Missing the waiting change");
  const named = people.places
    .flatMap(({ view }) => (view.kind === "people" ? view.people : []))
    .find((person) => person.userId === target)?.name;
  const chips = [...page.querySelectorAll('[aria-label="Who has access"] > li')];
  const saving = chips.filter((chip) => chip.textContent?.includes("Saving…"));
  expect(saving.map((chip) => chip.querySelector('[data-part="name"]')?.textContent)).toEqual([
    named,
  ]);
});

// witness: apps/web/src/components/settingsNext/access/AccessView.tsx | disabled={grantHeld || sending} → disabled={granting || sending}
it("SNX-ACCESS-GRANT: Another project's change holds a read grant but leaves Decline available.", () => {
  for (const [change, decline, grant] of [
    [otherProject, false, true],
    [waiting, true, true],
    [{ ...waiting, state: "failed" }, false, false],
  ] as const) {
    const page = document.createElement("div");
    const element = createElement(AccessView, {
      ...accessRecovery,
      access: projectAccessOf(
        { ...harbor, changes: [change] },
        { grants: true, requests: true, invite: true },
      ),
    });
    page.innerHTML = renderToStaticMarkup(
      stateElement({ ...access, viewFor: () => ({ element, route: undefined }) }, "recovery"),
    );
    const buttons = [...page.querySelectorAll("button")];
    expect(buttons.find((button) => button.textContent === "Let them read")?.disabled).toBe(grant);
    expect(buttons.find((button) => button.textContent === "Decline")?.disabled).toBe(decline);
  }
});

// witness: apps/web/src/components/settingsNext/access/AccessView.tsx | role="status" variant="note" → role="alert" variant="note"
it("SNX-ACCESS-LATE: An ask another Admin answered first is named above the asks still open, as news and not as a failure; breaks: the row leaves with no word, or the word reads as the open ask's.", () => {
  const page = document.createElement("div");
  const late = "Quinn's ask to read Production was already granted";
  const element = createElement(AccessView, {
    ...accessRecovery,
    access: { ...accessRecovery.access, lateAnswers: [{ id: "late", words: late }] },
  });
  page.innerHTML = renderToStaticMarkup(
    stateElement({ ...access, viewFor: () => ({ element, route: undefined }) }, "recovery"),
  );
  expect([...page.querySelectorAll('[role="status"]')].map((said) => said.textContent)).toContain(
    late,
  );
  expect(
    [...page.querySelectorAll('[role="alert"]')].filter((said) => said.textContent.includes(late)),
  ).toEqual([]);
});
