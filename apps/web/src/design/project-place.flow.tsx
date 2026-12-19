import type { ComponentProps } from "react";

import { PlacePageView } from "~/components/settingsNext/places/PlacePage";
import { PlacePageLink } from "~/components/settingsNext/SettingsSubPage";
import { Page } from "~/components/ui/page";
import { ChangeSiteTiles } from "~/components/zerops/addresses/ChangeSiteTiles";

import { organizationEvidence } from "./add-mate.fixtures";
import { defineFlow } from "./mount";
import { insideAddresses, placePageRecords, type PlacePageKey } from "./project-place.fixtures";
import { placeRowsFixtures, placeRowsWhen, type PlaceRowsRecord } from "./project-places.fixtures";
import states from "./project-place.states";
import { placeWorkFixtures, type PlaceWorkKey } from "./project-place-work.fixtures";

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
  const answers = placePageRecords[place];
  const row = placeRowsFixtures[record].rows.find(({ page }) => page === place);
  const addresses = work === "inside" ? insideAddresses : answers.addresses;
  return (
    <PlacePageView
      addresses={addresses}
      addressesLink={<PlacePageLink groupId={record} place={place} sub="addresses" />}
      groupId={record}
      platformHref="https://app.zerops.io"
      read="known"
      row={row}
      services={answers.services}
      // Its tiles: a part per service that answers, its first open address, then its others.
      tiles={
        row === undefined || row.kind === "dev" || addresses === undefined ? undefined : (
          <ChangeSiteTiles
            parts={[...new Set(addresses.open.map(({ service }) => service))].flatMap((service) => {
              const own = addresses.open.filter((address) => address.service === service);
              const [first] = own;
              return first === undefined
                ? []
                : [
                    {
                      key: service,
                      name: service,
                      mark: "running" as const,
                      address: { url: first.url, host: first.host, groupId: record },
                      addresses: {
                        all: own.map(({ url, host }) => ({ url, host })),
                        projectId: place,
                      },
                    },
                  ];
            })}
            place={row.kind}
          />
        )
      }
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
    "p2red-place-production": fixture("p2red", "p2red-production", "deploy-failed"),
    "teashop-place-no-key": fixture("teashop", "teashop-production", "no-key"),
    "xyz-place-inside": fixture("xyz", "xyz-production", "inside"),
  },
  view: (props) => (
    <Page>
      <PlaceFlowView {...props} />
    </Page>
  ),
});
