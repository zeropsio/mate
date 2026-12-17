import type { ComponentProps } from "react";

import { MatesView } from "~/components/settingsNext/mates/MatesView";
import { AddCard } from "~/components/ui/add-card";
import { Page } from "~/components/ui/page";
import { MateCard } from "~/components/zerops/primitives/MateCard";

import { defineFlow } from "./mount";
import { matesFixtures, type MatesRecord, type MatesRecordKey } from "./project-mates.fixtures";
import states from "./project-mates.states";

const noop = () => undefined;

export function MatesFlowView({ record }: { readonly record: MatesRecord }) {
  return (
    <Page>
      <MatesView
        kind="list"
        cards={record.cards.map(({ name, face, card, state, operation }) => (
          <MateCard
            automated={card.automated}
            cost={card.costCents}
            face={{ ...face, state: "idle" }}
            key={card.key}
            name={name}
            onFix={noop}
            operation={
              operation === true
                ? [
                    { id: "end-move", word: "End", label: "End", onSelect: noop },
                    { id: "continue-move", word: "Continue", label: "Continue", onSelect: noop },
                  ]
                : undefined
            }
            state={state}
            whose={record.whoseTogether === undefined ? card.whose : undefined}
            work={card.work}
          />
        ))}
        whoseTogether={record.whoseTogether}
        add={
          record.add ? (
            <AddCard
              line="Its own workspace and Previews"
              onSelect={noop}
              title="Add a Mate"
              wide={record.cards.length === 0}
            />
          ) : undefined
        }
      />
    </Page>
  );
}

type Props = ComponentProps<typeof MatesFlowView>;

export default defineFlow<(typeof states.states)[number], Props>(states, {
  frame: "page",
  states: Object.fromEntries(
    (Object.keys(matesFixtures) as ReadonlyArray<MatesRecordKey>).map((record) => [
      `${record}-mates`,
      { record: matesFixtures[record] },
    ]),
  ) as Record<(typeof states.states)[number]["id"], Props>,
  view: MatesFlowView,
});
