import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { stateElement } from "~/design/mount";
import { harbor, otherProject, owner, waiting } from "~/design/settings-access.fixtures";
import access from "~/design/settings-access.flow";

import { projectAccessPanel, type AccessFacts } from "./access.logic";

const actions = { grants: true, requests: true, merging: true };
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

// witness: apps/web/src/components/settingsNext/access/access.logic.ts | canGrant: canOfferRequests && request.may.grant, → canGrant: canOfferRequests && !request.may.grant,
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

// witness: apps/web/src/components/settingsNext/access/access.logic.ts | canDecline: canOfferRequests && request.may.decline, → canDecline: canOfferRequests && !request.may.decline,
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
    { count: 0, shown: 0, more: 0, place: "slot" },
    { count: 3, shown: 3, more: 0, place: "header" },
    { count: 12, shown: 8, more: 4, place: "header" },
  ];
  for (const { roleCode, manage } of scenarios) {
    for (const { count, shown, more, place } of lengths) {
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
            requests: { state: "known", requests: requestsOpen ? openRequests() : [] },
          },
          actions,
        );
        const scenario = `${roleCode}, ${count} grants, requests ${requestsOpen ? "open" : "closed"}`;
        expect(panel.requests, scenario).toHaveLength(manage && requestsOpen ? 2 : 0);
        expect(panel.readOnlyLine !== undefined, scenario).toBe(!manage);
        expect(panel.merging.canChange, scenario).toBe(manage);
        expect(panel.people.kind, scenario).toBe("ready");
        if (panel.people.kind !== "ready") continue;
        expect(panel.people.giveAccessAt, scenario).toBe(manage ? place : null);
        expect(panel.people.empty, scenario).toBe(count === 0);
        expect(panel.people.grants, scenario).toHaveLength(shown);
        expect(panel.people.more, scenario).toHaveLength(more);
      }
    }
  }
});

// witness: apps/web/src/components/settingsNext/access/access.logic.ts | return "owners-admins"; → return role === "OWNER" ? "owners-admins" : null;
it("SNX9: Access by role counts those who joined, in their role groups or reached by a grant, once each, and says the invited apart; breaks: the Access tab counts an invited person the project's Overview and the Team do not", () => {
  const panel = projectAccessPanel(owner.facts, actions);
  expect(panel.people.kind).toBe("ready");
  if (panel.people.kind !== "ready") return;
  expect(panel.people.roles.map(({ role, people }) => [role, people.length])).toEqual([
    ["owners-admins", 15],
    ["BASIC_USER", 1],
  ]);
  expect(panel.people.grants.map(({ person }) => person.key)).toEqual(["horejsi-prsi"]);
  expect(panel.people.roles.map(({ role, joined }) => [role, joined])).toEqual([
    ["owners-admins", 14],
    ["BASIC_USER", 1],
  ]);
  expect([panel.people.count, panel.people.invited]).toEqual([16, 1]);
});

// witness: apps/web/src/components/settingsNext/access/access.logic.ts | readOnlyLine: canChange ? undefined : lineWithoutPresses, → readOnlyLine: mayOffer ? undefined : lineWithoutPresses,
it("SNX10: Access explains why it has no change presses while the decision is unread or the viewer cannot change access.", () => {
  const { facts } = owner;
  const pendingMerging = { people: undefined, editable: undefined };
  const readStates = [
    { name: "read", facts, actions, give: true, merge: true },
    {
      name: "unread",
      facts: { ...facts, offers: {}, merging: pendingMerging },
      actions,
      give: false,
      merge: false,
    },
    {
      name: "merging read first",
      facts: { ...facts, offers: {} },
      actions,
      give: false,
      merge: true,
    },
    {
      name: "grants read first",
      facts: { ...facts, merging: pendingMerging },
      actions,
      give: true,
      merge: false,
    },
    {
      name: "no write handlers",
      facts,
      actions: { grants: false, requests: false, merging: false },
      give: false,
      merge: false,
    },
  ];
  const roles = [
    { roleCode: "OWNER", manage: true },
    { roleCode: "ADMIN", manage: true },
    { roleCode: "BASIC_USER", manage: false },
    { roleCode: "READ_ONLY", manage: false },
    { roleCode: "NO_ACCESS", manage: false },
    { roleCode: undefined, manage: false },
  ];
  for (const { roleCode, manage } of roles) {
    for (const { name, facts, actions, give, merge } of readStates) {
      const panel = projectAccessPanel(
        {
          ...facts,
          people: {
            ...facts.people,
            viewer: { membershipId: "viewer", ...(roleCode === undefined ? {} : { roleCode }) },
          },
        },
        actions,
      );
      const giveAccess = manage && give;
      const changeMerging = manage && merge;
      expect(
        {
          giveAccess: panel.people.kind === "ready" && panel.people.giveAccessAt !== null,
          changeMerging: panel.merging.canChange,
          canChange: panel.canChange,
          hasLine: panel.readOnlyLine !== undefined,
        },
        `${roleCode ?? "unread role"}, ${name}`,
      ).toEqual({
        giveAccess,
        changeMerging,
        canChange: giveAccess || changeMerging,
        hasLine: !giveAccess && !changeMerging,
      });
    }
  }
});
