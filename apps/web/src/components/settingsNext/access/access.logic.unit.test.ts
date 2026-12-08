// @vitest-environment happy-dom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { stateElement } from "~/design/mount";
import { harbor, otherProject, owner, waiting } from "~/design/settings-access.fixtures";
import access from "~/design/settings-access.flow";

import { projectAccessPanel, type AccessFacts } from "./access.logic";

const actions = { grants: true, requests: true, merging: true, invite: true };
const harborRequests = harbor.facts.requests;

function openRequests() {
  if (harborRequests.state !== "known") throw new Error("Harbor has two open requests");
  return harborRequests.requests;
}

// witness: apps/web/src/components/settingsNext/access/access.logic.ts | changeConcerns(change, scope), → (changeConcerns(change, scope) || change.state === "waiting"),
it("SNX1: Project Settings exposes the recovery presses HQ offers on access changes for this project only.", () => {
  const panel = projectAccessPanel({ ...harbor.facts, changes: [waiting, otherProject] }, actions);
  expect(panel.changes.map(({ operation }) => operation.id)).toEqual([waiting.id]);
  expect(panel.canRecover).toBe(true);
  const html = renderToStaticMarkup(stateElement(access, "recovery"));
  expect(html.match(/>Continue<\/button>/g)).toHaveLength(1);
  expect(html.match(/>Delete<\/button>/g)).toHaveLength(1);
});

// witness: apps/web/src/components/settingsNext/access/access.logic.ts | canGrant: request.may.grant, → canGrant: !request.may.grant,
it("SNX2: Project Settings offers to grant a read access request exactly when HQ offers grant on that row.", () => {
  const requests = openRequests().map((request, index) => ({
    ...request,
    may: { grant: index === 0, decline: false },
  }));
  const panel = projectAccessPanel(
    { ...harbor.facts, requests: { state: "known", requests } },
    actions,
  );
  expect(
    panel.requests.filter(({ canGrant }) => canGrant).map(({ request }) => request.id),
  ).toEqual(["request-quinn"]);
});

// witness: apps/web/src/components/settingsNext/access/access.logic.ts | canDecline: request.may.decline, → canDecline: !request.may.decline,
it("SNX3: Project Settings offers to decline a read access request exactly when HQ offers decline on that row.", () => {
  const requests = openRequests().map((request, index) => ({
    ...request,
    may: { grant: false, decline: index === 1 },
  }));
  const panel = projectAccessPanel(
    { ...harbor.facts, requests: { state: "known", requests } },
    actions,
  );
  expect(
    panel.requests.filter(({ canDecline }) => canDecline).map(({ request }) => request.id),
  ).toEqual(["request-sara"]);
});

// witness: apps/web/src/components/settingsNext/access/access.logic.ts | ?.changeGrant !== true → ?.changeGrant === true
it("SNX4: Project Settings offers to change a grant only for the person and place HQ names.", () => {
  const panel = projectAccessPanel(
    {
      ...owner.facts,
      offers: {
        ...owner.facts.offers,
        production: {
          state: "known",
          may: { addMember: false },
          members: { "horejsi-prsi": { changeGrant: false, addMember: false } },
        },
      },
    },
    actions,
  );
  expect(panel.people.kind).toBe("ready");
  if (panel.people.kind !== "ready") return;
  expect(
    panel.people.grants.map(({ person, places }) => ({
      person: person.key,
      places: places.filter(({ edit }) => edit !== null).map(({ column }) => column.projectId),
    })),
  ).toEqual([{ person: "horejsi-prsi", places: ["amos"] }]);
});

// witness: apps/web/src/components/settingsNext/access/access.logic.ts | || !offer.may.addMember → || offer.may.addMember
it("SNX5: Project Settings offers to add access to a place exactly when HQ offers to add a member there.", () => {
  const panel = projectAccessPanel(harbor.facts, actions);
  expect(panel.people.kind).toBe("ready");
  if (panel.people.kind !== "ready") return;
  expect(
    panel.people.additions.map(({ column, candidates }) => ({
      projectId: column.projectId,
      people: candidates.map(({ clientUserId }) => clientUserId),
    })),
  ).toEqual([
    { projectId: "production", people: ["sara"] },
    { projectId: "stage", people: ["sara"] },
  ]);
});

// witness: apps/web/src/components/settingsNext/access/access.logic.ts | const SHOWN_GRANTS = 8; → const SHOWN_GRANTS = 9;
it("SNX8: Access caps the grant list and offers its changes to Owners and Admins only.", () => {
  const scenarios = [
    { roleCode: "OWNER", manage: true },
    { roleCode: "ADMIN", manage: true },
    { roleCode: "NO_ACCESS", manage: false },
    { roleCode: "READ_ONLY", manage: false },
  ];
  const lengths = [
    { count: 0, shown: 0, more: 0 },
    { count: 3, shown: 3, more: 0 },
    { count: 12, shown: 8, more: 4 },
  ];
  for (const { roleCode, manage } of scenarios) {
    for (const { count, shown, more } of lengths) {
      for (const requestsOpen of [false, true]) {
        const input = harbor.facts.people;
        const stage = input.grants.stage;
        const selected = stage?.grants?.slice(0, count) ?? [];
        const ids = new Set(selected.map(({ clientUserId }) => clientUserId));
        const grants: AccessFacts["people"]["grants"] = Object.fromEntries(
          Object.entries(input.grants).map(([id, read]) => [
            id,
            { ...read, grants: read.grants?.filter(({ clientUserId }) => ids.has(clientUserId)) },
          ]),
        );
        const panel = projectAccessPanel(
          {
            ...harbor.facts,
            people: { ...input, grants, viewer: { membershipId: "viewer", roleCode } },
            editAccess: manage,
            requests: { state: "known", requests: requestsOpen ? openRequests() : [] },
          },
          actions,
        );
        const scenario = `${roleCode}, ${count} grants, requests ${requestsOpen ? "open" : "closed"}`;
        expect(panel.requests, scenario).toHaveLength(manage && requestsOpen ? 2 : 0);
        expect(panel.merging.canChange, scenario).toBe(manage);
        expect(panel.people.kind, scenario).toBe("ready");
        if (panel.people.kind !== "ready") continue;
        expect(panel.people.additions.length > 0, scenario).toBe(manage);
        expect(panel.people.empty, scenario).toBe(count === 0);
        expect(panel.people.grants, scenario).toHaveLength(shown);
        expect(panel.people.more, scenario).toHaveLength(more);
      }
    }
  }
});

// witness: apps/web/src/components/settingsNext/access/access.logic.ts | requests.state === "unread" || requests.state === "reading" → requests.state === "unread"
it("SNX11: Access waits for the request read and people together so existing requests cannot insert a card above a drawn roster.", () => {
  const { facts } = harbor;
  const cases = [
    {
      facts: { ...facts, requests: { state: "reading" } },
      people: false,
      requests: [],
    },
    {
      facts: {
        ...facts,
        people: {
          ...facts.people,
          members: { known: false, status: "loading", refused: false, list: [] },
        },
      },
      people: false,
      requests: [],
    },
    {
      facts,
      people: true,
      requests: ["request-quinn", "request-sara"],
    },
    {
      facts: { ...facts, requests: { state: "known", requests: [] } },
      people: true,
      requests: [],
    },
    {
      facts: {
        ...facts,
        people: { ...facts.people, viewer: { membershipId: "viewer", roleCode: "READ_ONLY" } },
        editAccess: false,
        requests: { state: "reading" },
      },
      people: true,
      requests: [],
    },
  ] as const satisfies ReadonlyArray<{
    readonly facts: AccessFacts;
    readonly people: boolean;
    readonly requests: ReadonlyArray<string>;
  }>;
  for (const scenario of cases) {
    const panel = projectAccessPanel(scenario.facts, actions);
    expect(panel.people.kind === "ready").toBe(scenario.people);
    expect(panel.requests.map(({ request }) => request.id)).toEqual(scenario.requests);
  }
});

// witness: apps/web/src/components/settingsNext/access/AccessView.tsx | panel={panel.merging.canChange ? merging : undefined} → panel={undefined}
it("SNX12: Who merges and releases unfolds its choices in place under its row for those who may change them, opening no dialog.", async () => {
  const actFlag = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(() => root.render(stateElement(access, "owner")));
    const row = [...container.querySelectorAll<HTMLElement>("[aria-expanded]")].find((element) =>
      element.textContent?.includes("Who merges and releases"),
    );
    expect(row?.getAttribute("aria-expanded")).toBe("false");
    await act(() => row?.click());
    expect(row?.getAttribute("aria-expanded")).toBe("true");
    expect(container.textContent).toContain(owner.merging);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  } finally {
    await act(() => root.unmount());
    container.remove();
    if (actFlag) Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", actFlag);
    else Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  }
});
