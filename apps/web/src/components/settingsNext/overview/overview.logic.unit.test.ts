import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { EnvironmentSetupCards } from "~/components/zerops/EnvironmentSetupCards";
import { legacyStateElement } from "~/design/mount";
import { projectHomeFixtures } from "~/design/project-home.fixtures";

const {
  props: { groupId },
  evidence,
} = projectHomeFixtures["overview-wizzard"];

function inProject(element: ReactElement) {
  return renderToStaticMarkup(legacyStateElement(element, evidence));
}

// witness: packages/client-runtime/src/data/projections/project/projectSetup.ts | const app = hqNavigation.derive(read, orgId).structure?.apps.find(({ id }) => id === appId); → const app = hqNavigation.derive(read, orgId).structure?.apps.find(({ operation }) => operation !== undefined);
it("SNPA26: The Overview shows its own project's Stage or Production setup that failed, with its Dismiss, and never another project's; breaks: a project's Overview shows another project's setup card", () => {
  const { evidence: setup } = projectHomeFixtures["overview-setup"];
  const cards = (groupId: string) =>
    renderToStaticMarkup(
      legacyStateElement(
        createElement(EnvironmentSetupCards, { groups: [{ groupId, name: groupId }] }),
        setup,
      ),
    );
  const own = cards(groupId);
  expect(own.match(/data-zerops-creation-outcome="(\w+)"/gu)).toEqual([
    'data-zerops-creation-outcome="failed"',
  ]);
  expect(
    own.match(/<button\b[^>]*>[^<]*<\/button>/gu)?.map((press) => press.replace(/<[^>]+>/gu, "")),
  ).toEqual(["Dismiss"]);
  expect(cards("harbor")).toBe("");
});
