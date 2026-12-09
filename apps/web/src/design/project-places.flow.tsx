import type { ComponentProps } from "react";

import { PlaceFooterLine, PlacesView } from "~/components/settingsNext/places/PlacesView";
import { AddCard } from "~/components/ui/add-card";
import { Page } from "~/components/ui/page";
import { DevLine } from "~/components/zerops/primitives/DraftRow";
import { MateCard } from "~/components/zerops/primitives/MateCard";

import { organizationEvidence } from "./add-mate.fixtures";
import { defineFlow } from "./mount";
import { placeFooterRecords } from "./project-place.fixtures";
import { overviewRecords } from "./project-overview.fixtures";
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
    record in overviewRecords
      ? overviewRecords[record as keyof typeof overviewRecords].mates
      : undefined;
  const footers = placeFooterRecords[record] ?? {};
  const dev =
    record in devWorkFixtures ? devWorkFixtures[record as keyof typeof devWorkFixtures] : undefined;
  return (
    <PlacesView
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
      unavailable={false}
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
    "nebius-stages-places": fixture("nebius"),
    "nebius-places": fixture("nebius"),
    "mateweb-places": fixture("mateweb"),
    "p2team-places": fixture("p2team"),
    "xyz-places": fixture("xyz"),
    "p2empty-places": fixture("p2empty"),
  },
  view: (props) => (
    <Page>
      <PlacesFlowView {...props} />
    </Page>
  ),
});
