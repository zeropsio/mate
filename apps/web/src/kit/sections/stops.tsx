import { PersonAvatar } from "~/components/zerops/primitives";
import { StopGlyph, type StopIndex, Stops } from "~/components/ui/stops";

import { defineKitSection } from "../kitSection";
import { Specimen, SpecimenBlock, SpecimenGrid, Specimens } from "../Specimen";

const LIFE = ["Backlog", "In progress", "In review", "Merged", "Live"] as const;
const AT: ReadonlyArray<StopIndex> = [0, 1, 2, 3, 4];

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
            <Stops at={1} stops={LIFE} strong tone="warning" words="Needs you" />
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
      <SpecimenBlock
        note="A work's lead: the work as one sheet at each stop, in that stop's ink; attention where it waits on the reader, failed where it failed, muted where it is stopped."
        title="The stop's glyph"
      >
        <SpecimenGrid size="md">
          <Specimen label='size="sm"' note="Rows, cards and the app bar">
            <span className="flex items-center gap-3">
              {AT.map((stop) => (
                <StopGlyph key={stop} label={LIFE[stop]} stop={stop} />
              ))}
            </span>
          </Specimen>
          <Specimen label='size="lg"' note="Where a stop is named on its own">
            <span className="flex items-center gap-3">
              {AT.map((stop) => (
                <StopGlyph key={stop} label={LIFE[stop]} size="lg" stop={stop} />
              ))}
            </span>
          </Specimen>
          <Specimen
            label='tone="attention" | "failed" | "muted"'
            note="What the work's state says over its stop"
          >
            <span className="flex items-center gap-3">
              <StopGlyph label={LIFE[1]} stop={1} tone="attention" />
              <StopGlyph label={LIFE[2]} stop={2} tone="failed" />
              <StopGlyph label={LIFE[4]} stop={4} tone="muted" />
            </span>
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
