import type { ComponentProps } from "react";

import { PlacePageView } from "~/components/settingsNext/places/PlacePage";
import { PlacePageLink } from "~/components/settingsNext/SettingsSubPage";
import { Page } from "~/components/ui/page";

import { organizationEvidence } from "./add-mate.fixtures";
import { defineFlow } from "./mount";
import { placePageRecords, placeWorkAnswers, type PlacePageKey } from "./project-place.fixtures";
import { placeRowsFixtures, placeRowsWhen, type PlaceRowsRecord } from "./project-places.fixtures";
import states from "./project-place.states";
import {
  placeServiceAction,
  placeWorkFixtures,
  type PlaceWorkKey,
} from "./project-place-work.fixtures";

/** One place's page of one record. */
export function PlaceFlowView({
  record,
  place,
  work,
}: {
  readonly record: PlaceRowsRecord;
  readonly place: PlacePageKey;
  /** What its work shows (`PlaceWork`); none where the state is about the place alone. */
  readonly work?: PlaceWorkKey | undefined;
}) {
  const answers = {
    ...placePageRecords[place],
    ...(work === undefined ? undefined : placeWorkAnswers[work]),
  };
  const row = placeRowsFixtures[record].rows.find(({ page }) => page === place);
  return (
    <PlacePageView
      addresses={answers.addresses}
      addressesLink={<PlacePageLink groupId={record} place={place} sub="addresses" />}
      groupId={record}
      platformHref="https://app.zerops.io"
      read="known"
      row={row}
      services={{ ...answers.services, actionOf: placeServiceAction }}
      vault={{
        line: answers.vault,
        empty: answers.vault === "No values yet",
        link: <PlacePageLink groupId={record} place={place} sub="vault" />,
      }}
      when={placeRowsWhen}
      work={work === undefined ? undefined : placeWorkFixtures[work]}
    />
  );
}

type Props = ComponentProps<typeof PlaceFlowView>;

const fixture = (record: PlaceRowsRecord, place: PlacePageKey, work?: PlaceWorkKey) => ({
  kind: "evidence" as const,
  evidence: organizationEvidence,
  props: { record, place, work } satisfies Props,
});

export default defineFlow<(typeof states.states)[number], Props>(states, {
  frame: "page",
  states: {
    "p2team-place-production": fixture("p2team", "p2team-production"),
    "xyz-place-production": fixture("xyz", "xyz-production"),
    "nursery-place-production": fixture("nursery", "nursery-production", "releases"),
    "nursery-place-production-stage": fixture("nursery", "nursery-production", "releases-stage"),
    "nursery-place-stage": fixture("nursery", "nursery-stage", "stage-running"),
    "nursery-place-stage-created": fixture("nursery", "nursery-stage", "stage-being-created"),
    "nursery-place-stage-removed": fixture("nursery", "nursery-stage", "stage-being-removed"),
    "place-first-release": fixture("nursery", "nursery-production", "first-release"),
    "place-parts-offer": fixture("nursery", "nursery-production", "parts-offer"),
    "place-parts-working": fixture("nursery", "nursery-production", "parts-working"),
    "place-parts-signed-out": fixture("nursery", "nursery-production", "parts-signed-out"),
    "place-parts-unknown": fixture("nursery", "nursery-production", "parts-unknown"),
    "p2red-place-production": fixture("p2red", "p2red-production", "deploy-failed"),
    "teashop-place-no-key": fixture("teashop", "teashop-production", "no-key"),
    "xyz-place-inside": fixture("xyz", "xyz-production", "inside"),
    "nursery-place-many-parts": fixture("nursery", "nursery-production", "many-parts"),
  },
  view: (props) => (
    <Page>
      <PlaceFlowView {...props} />
    </Page>
  ),
});
