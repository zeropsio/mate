import { STOP_WORDS, WORK_PHASE_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { PersonAvatar } from "~/components/zerops/primitives";
import { StopGlyph, type StopIndex, Stops } from "~/components/ui/stops";

import { defineKitSection } from "../kitSection";
import { Specimen, SpecimenBlock, SpecimenGrid, Specimens } from "../Specimen";

const AT: ReadonlyArray<StopIndex> = [0, 1, 2, 3, 4];

function StopsSpecimens() {
  return (
    <Specimens>
      <SpecimenBlock
        note="Passed stops filled, the one it stands at lit in its tone, those ahead hollow. Each mark names its stop on hover."
        title="Where it stands"
      >
        <SpecimenGrid size="md">
          <Specimen label="at={-1}" note="Backlog">
            <Stops at={-1} stops={STOP_WORDS} words="2nd in line" />
          </Specimen>
          <Specimen label='at={0} tone="info" pulse' note="Work running at the stop">
            <Stops at={0} pulse stops={STOP_WORDS} tone="info" words="Sol is at work" />
          </Specimen>
          <Specimen label='at={1} tone="warning" strong' note="It waits on the reader">
            <Stops at={1} stops={STOP_WORDS} strong tone="warning" words="Needs you" />
          </Specimen>
          <Specimen label='at={3} tone="success"' note="The last stop">
            <Stops at={3} stops={STOP_WORDS} tone="success" words="Live" />
          </Specimen>
          <Specimen label="Three stops" note="A run that ends a stop earlier">
            <Stops at={2} stops={STOP_WORDS.slice(0, 3)} tone="success" words="Merged" />
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
      <SpecimenBlock note="Who set it going, joined to the first stop." title="With a lead">
        <SpecimenGrid size="md">
          <Specimen label="lead={<PersonAvatar size={16} />}" note="Who put a task">
            <Stops
              at={-1}
              fact="Put on the Board by Rhea"
              lead={<PersonAvatar name="Rhea" size={16} />}
              stops={STOP_WORDS}
              words="2nd in line"
            />
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
      <SpecimenBlock
        note="A work's lead: a circle that fills stop by stop, in that stop's own hue; attention where it waits on the reader, failed where it failed, muted where it is stopped."
        title="The stop's glyph"
      >
        <SpecimenGrid size="md">
          <Specimen label='size="sm"' note="Rows, cards and the app bar">
            <span className="flex items-center gap-3">
              {AT.map((stop) => (
                <StopGlyph key={stop} label={WORK_PHASE_WORDS[stop]} stop={stop} />
              ))}
            </span>
          </Specimen>
          <Specimen label='size="lg"' note="Where a stop is named on its own">
            <span className="flex items-center gap-3">
              {AT.map((stop) => (
                <StopGlyph key={stop} label={WORK_PHASE_WORDS[stop]} size="lg" stop={stop} />
              ))}
            </span>
          </Specimen>
          <Specimen
            label='tone="attention" | "failed" | "muted"'
            note="What the work's state says over its stop"
          >
            <span className="flex items-center gap-3">
              <StopGlyph label={WORK_PHASE_WORDS[1]} stop={1} tone="attention" />
              <StopGlyph label={WORK_PHASE_WORDS[2]} stop={2} tone="failed" />
              <StopGlyph label={WORK_PHASE_WORDS[4]} stop={4} tone="muted" />
            </span>
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
      <SpecimenBlock note="Every stop named under its mark, where there is room." title="Labelled">
        <SpecimenGrid size="md">
          <Specimen label="labelled" note="An opened task's head">
            <div className="w-80">
              <Stops at={2} labelled stops={STOP_WORDS} tone="info" />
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
  purpose: "A change’s ladder from In progress to Live. Grouped rows use the phase’s glyph.",
  group: "Kit",
  kind: "Data",
  source: "apps/web/src/components/ui/stops.tsx",
  render: () => <StopsSpecimens />,
});
