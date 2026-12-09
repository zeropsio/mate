import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { EnvironmentSetupCards } from "~/components/zerops/EnvironmentSetupCards";
import { legacyStateElement } from "~/design/mount";
import { projectHomeFixtures } from "~/design/project-home.fixtures";
import { DEV_ROW } from "~/design/project-places.fixtures";
import { OverviewPlacesView } from "./OverviewPlaces";

const {
  props: { groupId },
  evidence,
} = projectHomeFixtures["overview-wizzard"];

function inProject(element: ReactElement) {
  return renderToStaticMarkup(legacyStateElement(element, evidence));
}

function overviewPlacesOf({
  read = "known",
  unavailable = false,
}: {
  readonly read?: "reading" | "known";
  readonly unavailable?: boolean;
}) {
  return inProject(
    createElement(OverviewPlacesView, {
      dev: undefined,
      groupId,
      onAction: undefined,
      rows: { read, rows: read === "known" ? [DEV_ROW] : [], failed: false },
      soleMate: undefined,
      unavailable,
      when: () => undefined,
    }),
  );
}

// witness: apps/web/src/components/settingsNext/overview/OverviewPlaces.tsx | {rows.read === "reading" && unavailable ? ( → {rows.read === "reading" && !unavailable ? (
it("SNPA29: The Overview's Places card says its places are unavailable once the project cannot be read, and holds stand-ins only while they are read; breaks: an unreadable project's card waits forever", () => {
  expect([
    overviewPlacesOf({ read: "reading", unavailable: true }).includes('data-slot="loading"'),
    overviewPlacesOf({ read: "reading" }).includes('data-slot="loading"'),
  ]).toEqual([false, true]);
});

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
