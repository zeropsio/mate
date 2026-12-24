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
        note="A dot where it passed, its ring and dot where it stands, its ring alone ahead; main is its branch. Each mark names its stop on hover."
        title="Where it stands"
      >
        <SpecimenGrid size="md">
          <Specimen label="at={-1}" note="Backlog">
            <Stops at={-1} stops={STOP_WORDS} words="2nd in line" />
          </Specimen>
          <Specimen label="at={0} pulse" note="Work running at the stop: its ring turns">
            <Stops at={0} pulse stops={STOP_WORDS} words="Sol is at work" />
          </Specimen>
          <Specimen label="at={1} strong" note="It waits on the reader: its words say it">
            <Stops at={1} stops={STOP_WORDS} strong words="Needs you" />
          </Specimen>
          <Specimen label="at={3}" note="Production, live: the one green dot">
            <Stops at={3} stops={STOP_WORDS} words="Live" />
          </Specimen>
          <Specimen label="Three stops" note="A run that ends a stop earlier">
            <Stops at={2} stops={STOP_WORDS.slice(0, 3)} words="Merged" />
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
        note="A work's lead, in the text's ink: a ring with its dot, main's branch, Production's green dot. Red where it failed, muted where it is stopped, its ring turning while it is worked on."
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
          <Specimen label='tone="failed" | "muted"' note="What the work's state says over its stop">
            <span className="flex items-center gap-3">
              <StopGlyph label={WORK_PHASE_WORDS[2]} stop={2} tone="failed" />
              <StopGlyph label={WORK_PHASE_WORDS[4]} stop={4} tone="muted" />
            </span>
          </Specimen>
          <Specimen label="standing, turns" note="Ahead, where it stands, passed, worked on">
            <span className="flex items-center gap-3">
              <StopGlyph label={WORK_PHASE_WORDS[2]} standing="ahead" stop={2} />
              <StopGlyph label={WORK_PHASE_WORDS[2]} stop={2} />
              <StopGlyph label={WORK_PHASE_WORDS[2]} standing="passed" stop={2} />
              <StopGlyph label={WORK_PHASE_WORDS[2]} stop={2} turns />
            </span>
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
      <SpecimenBlock note="Every stop named under its mark, where there is room." title="Labelled">
        <SpecimenGrid size="md">
          <Specimen label="labelled" note="An opened task's head">
            <div className="w-80">
              <Stops at={2} labelled stops={STOP_WORDS} />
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
  purpose: "A change’s ladder from Draft to Production. Grouped rows use the stop’s glyph.",
  group: "Kit",
  kind: "Data",
  source: "apps/web/src/components/ui/stops.tsx",
  render: () => <StopsSpecimens />,
});
