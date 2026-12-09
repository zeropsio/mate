import { AddCard } from "~/components/ui/add-card";

import { defineKitSection } from "../kitSection";
import { Specimen, SpecimenBlock, SpecimenGrid, Specimens } from "../Specimen";

const noop = () => undefined;

export default defineKitSection({
  id: "add-card",
  title: "Add card",
  purpose:
    "The one door that adds a thing to a list of cards: a dashed card at the list's end, its title and a line saying what the new thing brings. Only where the add is offered.",
  group: "Chosen",
  kind: "Actions",
  source: "apps/web/src/components/ui/add-card.tsx",
  render: () => (
    <Specimens>
      <SpecimenBlock title="At a list's end">
        <SpecimenGrid size="lg">
          <Specimen label="<AddCard>" note="after the last card">
            <ul className="grid">
              <AddCard line="Its own workspace and Previews" onSelect={noop} title="Add a Mate" />
            </ul>
          </Specimen>
          <Specimen label="wide" note="the list's only card">
            <ul className="grid grid-cols-2">
              <AddCard
                line="A copy of Production to try changes on"
                onSelect={noop}
                title="Add a Stage"
                wide
              />
            </ul>
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
    </Specimens>
  ),
});
