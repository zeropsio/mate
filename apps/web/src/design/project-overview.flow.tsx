import type { ComponentProps } from "react";

import { Overview, overviewTabLink } from "~/components/settingsNext/overview/Overview";
import { OverviewPlacesView } from "~/components/settingsNext/overview/OverviewPlaces";
import { AddCard } from "~/components/ui/add-card";
import { Page } from "~/components/ui/page";
import { MateCard } from "~/components/zerops/primitives/MateCard";

import { organizationEvidence } from "./add-mate.fixtures";
import { defineFlow } from "./mount";
import {
  overviewRecords,
  type OverviewRecord,
  type OverviewRecordKey,
} from "./project-overview.fixtures";
import { placeRowsFixtures, placeRowsWhen } from "./project-places.fixtures";
import { devWorkFixtures } from "./project-work.fixtures";
import states from "./project-overview.states";

const noop = () => undefined;

function OverviewFlowView({
  record,
  groupId,
}: {
  readonly record: OverviewRecord;
  readonly groupId: string;
}) {
  const { mates } = record;
  return (
    <Page>
      <Overview
        access={record.access}
        code={record.code}
        mates={{
          kind: "cards",
          whoseTogether: mates.whoseTogether,
          cards: mates.cards.map(({ name, face, card, state }) => (
            <MateCard
              automated={card.automated}
              face={{ ...face, state: "idle" }}
              key={card.key}
              name={name}
              onFix={noop}
              state={state}
              whose={mates.whoseTogether === undefined ? card.whose : undefined}
              work={card.work}
            />
          )),
          add: mates.add ? (
            <AddCard
              line="Its own workspace and Previews"
              onSelect={noop}
              title="Add a Mate"
              wide
            />
          ) : null,
        }}
        open={overviewTabLink(groupId)}
        places={
          <OverviewPlacesView
            dev={devWorkFixtures[record.places]}
            groupId={groupId}
            onAction={noop}
            rows={placeRowsFixtures[record.places]}
            soleMate={undefined}
            unavailable={false}
            when={placeRowsWhen}
          />
        }
        setups={null}
        spend={record.spend}
        step={record.step}
        onStep={noop}
      />
    </Page>
  );
}

type Props = ComponentProps<typeof OverviewFlowView>;

const RECORDS = Object.keys(overviewRecords) as ReadonlyArray<OverviewRecordKey>;

// Addresses open through the account (`useOpenAddress`), so each state mounts with one.
const fixture = (record: OverviewRecordKey) => ({
  kind: "evidence" as const,
  evidence: organizationEvidence,
  props: { record: overviewRecords[record], groupId: record } satisfies Props,
});

export default defineFlow<(typeof states.states)[number], Props>(states, {
  frame: "page",
  states: Object.fromEntries(
    RECORDS.map((record) => [`${record}-overview`, fixture(record)]),
  ) as Record<(typeof states.states)[number]["id"], ReturnType<typeof fixture>>,
  view: OverviewFlowView,
});
