import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { stateElement } from "~/design/mount";
import access from "~/design/settings-access.flow";

function expectEnabled(press: RegExpMatchArray | null) {
  expect(press).not.toBeNull();
  const attributes = press?.[1]?.match(/[\w-]+(?:="[^"]*")?/g) ?? [];
  expect(attributes).not.toContain('disabled=""');
  expect(attributes).not.toContain('aria-disabled="true"');
}

// witness: apps/web/src/components/settingsNext/access/access.logic.ts | changeConcerns(change, scope), → (changeConcerns(change, scope) || change.state === "waiting"),
it("SNX1: Project Settings exposes the recovery presses HQ offers on access changes for this project only.", () => {
  const html = renderToStaticMarkup(stateElement(access, "recovery"));
  const presses = [...html.matchAll(/<button\b[^>]*>([^<]+)<\/button>/g)].map((press) => press[1]);
  expect(presses).toEqual(["Continue", "Delete"]);
});

// witness: apps/web/src/components/zerops/projects/ReadAccessRequestActions.tsx | {request.may.grant ? ( → {!request.may.grant ? (
it("SNX2: Project Settings offers to grant a read access request exactly when HQ offers grant on that row.", () => {
  const grant = /<button\b([^>]*)>Grant read access<\/button>/;
  const offered = renderToStaticMarkup(stateElement(access, "reviewing-requests"));
  expectEnabled(offered.match(/Rob Chen asks.*?<\/li>/s)?.[0].match(grant) ?? null);
  expect(offered.match(/Lena Marsh asks.*?<\/li>/s)?.[0]).not.toMatch(grant);
  expect(renderToStaticMarkup(stateElement(access, "reader"))).not.toMatch(grant);
});

// witness: apps/web/src/components/zerops/projects/ReadAccessRequestActions.tsx | {request.may.decline ? ( → {!request.may.decline ? (
it("SNX3: Project Settings offers to decline a read access request exactly when HQ offers decline on that row.", () => {
  const decline = /<button\b([^>]*)>Decline<\/button>/;
  const offered = renderToStaticMarkup(stateElement(access, "reviewing-requests"));
  expectEnabled(offered.match(/Lena Marsh asks.*?<\/li>/s)?.[0].match(decline) ?? null);
  expect(offered.match(/Rob Chen asks.*?<\/li>/s)?.[0]).not.toMatch(decline);
  expect(renderToStaticMarkup(stateElement(access, "reader"))).not.toMatch(decline);
});

// witness: apps/web/src/components/settingsNext/access/access.logic.ts | ?.changeGrant !== true → ?.changeGrant === true
it("SNX4: Project Settings offers to change a grant only for the person and place HQ names.", () => {
  const juniper = /<button\b([^>]*aria-label="Rob Chen on Juniper:[^"]+\. Change"[^>]*)>/;
  const offered = renderToStaticMarkup(stateElement(access, "changing-grants"));
  expectEnabled(offered.match(juniper));
  expect(offered).not.toMatch(
    /aria-label="(?:Rob Chen on Production|Lena Marsh on Juniper):[^"]+\. Change"/,
  );
  expect(renderToStaticMarkup(stateElement(access, "reader"))).not.toMatch(juniper);
});

// witness: apps/web/src/components/settingsNext/access/access.logic.ts | || !offer.may.addMember → || offer.may.addMember
it("SNX5: Project Settings offers to add access to a place exactly when HQ offers to add a member there.", () => {
  const production = /<button\b([^>]*aria-label="Add access to Production"[^>]*)>/;
  const offered = renderToStaticMarkup(stateElement(access, "changing-grants"));
  expectEnabled(offered.match(production));
  expect(offered).not.toContain('aria-label="Add access to Juniper"');
  expect(renderToStaticMarkup(stateElement(access, "reader"))).not.toMatch(production);
});

// witness: apps/web/src/components/settingsNext/access/AccessView.tsx | && access.organization.may.invite → && !access.organization.may.invite
it("SNX6: Project Settings offers to invite someone exactly when HQ offers an organization invitation.", () => {
  const invite = /<a\b([^>]*href="[^"]*invite=true"[^>]*)>Invite someone<\/a>/;
  expectEnabled(renderToStaticMarkup(stateElement(access, "changing-grants")).match(invite));
  expect(renderToStaticMarkup(stateElement(access, "reader"))).not.toMatch(invite);
});

// witness: apps/web/src/components/settingsNext/access/StageAccess.tsx | if (access?.state !== "known") return null; → if (access?.state !== "known" || access.repositories.some(({ access }) => access === "listed")) return null;
it("SNX7: Project Settings offers to view Git Stage repository access only when HQ answers for that Stage.", () => {
  const stage = /<button\b([^>]+)>Repository access · Git Stage/;
  expectEnabled(renderToStaticMarkup(stateElement(access, "changing-grants")).match(stage));
  expect(renderToStaticMarkup(stateElement(access, "reader"))).not.toMatch(stage);
});
