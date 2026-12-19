import type { ComponentProps } from "react";

import { PlaceFooterLine, PlacesView } from "~/components/settingsNext/places/PlacesView";
import { AddCard } from "~/components/ui/add-card";
import { ChangeSiteTiles } from "~/components/zerops/addresses/ChangeSiteTiles";
import { Page } from "~/components/ui/page";
import { DevLine } from "~/components/zerops/primitives/DevLine";
import { MateCard } from "~/components/zerops/primitives/MateCard";
import { StageMissing } from "~/components/zerops/place/StageMissing";

import { organizationEvidence } from "./add-mate.fixtures";
import { defineFlow } from "./mount";
import { placeFooterRecords } from "./project-place.fixtures";
import { overviewMates } from "./project-overview.fixtures";
import { devWorkFixtures } from "./project-work.fixtures";
import { placeRowsFixtures, placeRowsWhen, type PlaceRowsRecord } from "./project-places.fixtures";
import states from "./project-places.states";

const noop = () => undefined;

/** Places of one record, as the Places tab draws them. */
export function PlacesFlowView({
  record,
  groupId,
}: {
  readonly record: PlaceRowsRecord;
  readonly groupId: string;
}) {
  const mates =
    record in overviewMates ? overviewMates[record as keyof typeof overviewMates] : undefined;
  const footers = placeFooterRecords[record] ?? {};
  const dev =
    record in devWorkFixtures ? devWorkFixtures[record as keyof typeof devWorkFixtures] : undefined;
  return (
    <PlacesView
      stageMissing={<StageMissing onAdd={noop} />}
      addStage={
        <ul className="grid">
          <AddCard
            line="Another copy of Production, on its own address"
            onSelect={noop}
            title="Add a Stage"
            wide
          />
        </ul>
      }
      devLine={dev === undefined ? undefined : <DevLine dev={dev} />}
      devMates={
        mates === undefined || mates.cards.length === 0
          ? null
          : mates.cards.map(({ name, face, card, state }) => (
              <MateCard
                automated={card.automated}
                cost={card.costCents}
                face={{ ...face, state: "idle" }}
                key={card.key}
                name={name}
                onFix={noop}
                state={state}
                whose={mates.whoseTogether === undefined ? card.whose : undefined}
                work={card.work}
              />
            ))
      }
      footer={(row) => {
        const footer = footers[row.id];
        return footer === undefined ? null : <PlaceFooterLine footer={footer} />;
      }}
      groupId={groupId}
      onAction={noop}
      rows={placeRowsFixtures[record]}
      soleMate={undefined}
      // Each place's tiles, one per address its record holds, named by the host's first word.
      tiles={(row) =>
        row.kind === "dev" || row.projectId === undefined ? undefined : (
          <ChangeSiteTiles
            parts={row.addresses.map(({ host, url }) => ({
              key: host,
              name: host.split(/[.-]/u)[0] ?? host,
              mark: "running",
              address: { url, host, groupId },
            }))}
            place={row.kind}
          />
        )
      }
      when={placeRowsWhen}
    />
  );
}

type Props = ComponentProps<typeof PlacesFlowView>;

const fixture = (record: PlaceRowsRecord) => ({
  kind: "evidence" as const,
  evidence: organizationEvidence,
  props: { record, groupId: record } satisfies Props,
});

export default defineFlow<(typeof states.states)[number], Props>(states, {
  frame: "page",
  states: {
    "nursery-stages-places": fixture("nursery"),
    "nursery-places": fixture("nursery"),
    "mateweb-places": fixture("mateweb"),
    "p2team-places": fixture("p2team"),
    "xyz-places": fixture("xyz"),
    "p2empty-places": fixture("p2empty"),
    "shopdoor-places": fixture("shopdoor"),
  },
  view: (props) => (
    <Page>
      <PlacesFlowView {...props} />
    </Page>
  ),
});
