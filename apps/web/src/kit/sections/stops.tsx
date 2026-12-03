import { PersonAvatar } from "~/components/zerops/primitives";
import { Stops } from "~/components/ui/stops";

import { defineKitSection } from "../kitSection";
import { Specimen, SpecimenBlock, SpecimenGrid, Specimens } from "../Specimen";

const LIFE = ["Not started", "Working on", "Checked", "Merged", "Live"] as const;

function StopsSpecimens() {
  return (
    <Specimens>
      <SpecimenBlock
        note="Passed stops filled, the one it stands at lit in its tone, those ahead hollow. Each mark names its stop on hover."
        title="Where it stands"
      >
        <SpecimenGrid size="md">
          <Specimen label="at={-1}" note="Not on its way yet">
            <Stops at={-1} stops={LIFE} words="Not on the Board yet" />
          </Specimen>
          <Specimen label='at={1} tone="info" pulse' note="Work running at the stop">
            <Stops at={1} pulse stops={LIFE} tone="info" words="Sol is at work" />
          </Specimen>
          <Specimen label='at={1} tone="warning" strong' note="It waits on the reader">
            <Stops at={1} stops={LIFE} strong tone="warning" words="Waiting for you" />
          </Specimen>
          <Specimen label='at={4} tone="success"' note="The last stop">
            <Stops at={4} stops={LIFE} tone="success" words="Live" />
          </Specimen>
          <Specimen label="stops={4}" note="A run that ends a stop earlier">
            <Stops at={3} stops={LIFE.slice(0, 4)} tone="success" words="Merged" />
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
      <SpecimenBlock note="Who set it going, joined to the first stop." title="With a lead">
        <SpecimenGrid size="md">
          <Specimen label="lead={<PersonAvatar size={16} />}" note="Who put a task">
            <Stops
              at={0}
              fact="Put on the Board by Rhea"
              lead={<PersonAvatar name="Rhea" size={16} />}
              stops={LIFE}
              words="2nd in line"
            />
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
      <SpecimenBlock note="Every stop named under its mark, where there is room." title="Labelled">
        <SpecimenGrid size="md">
          <Specimen label="labelled" note="An opened task's head">
            <div className="w-80">
              <Stops at={2} labelled stops={LIFE} tone="info" />
            </div>
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
    </Specimens>
  );
}

export default defineKitSection({
  id: "stops",
  title: "Stops",
  purpose:
    "A thing's way through a fixed run of stops, as one drawn line: a task from the Board to Live.",
  group: "Kit",
  kind: "Data",
  source: "apps/web/src/components/ui/stops.tsx",
  render: () => <StopsSpecimens />,
});
