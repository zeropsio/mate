import { Card } from "~/components/ui/card";
import { Row } from "~/components/ui/row";
import { StatePill, StatusMark, type StatusTone } from "~/components/ui/status-mark";

import { defineKitSection } from "../kitSection";
import { Specimen, SpecimenBlock, SpecimenGrid, Specimens } from "../Specimen";

const STATES: ReadonlyArray<{
  readonly word: string;
  readonly tone: StatusTone;
  readonly moving?: boolean;
}> = [
  { word: "Live", tone: "success" },
  { word: "Deploying", tone: "info", moving: true },
  { word: "Waits on you", tone: "warning" },
  { word: "Release failed", tone: "danger" },
  { word: "Outside Mate", tone: "neutral" },
];

export default defineKitSection({
  id: "status-mark",
  title: "Status mark",
  purpose:
    "A state said as a dot and one word. StatusMark stands in a row's line, in its muted ink, red only when it failed; StatePill stands once in a page's head. The word is never hidden.",
  group: "Chosen",
  kind: "Labels",
  source: "apps/web/src/components/ui/status-mark.tsx",
  render: () => (
    <Specimens>
      <SpecimenBlock note="Dot, then word; it breathes while work runs." title="StatusMark">
        <SpecimenGrid size="md">
          {STATES.map((state) => (
            <Specimen key={state.word} label={`tone="${state.tone}"`}>
              <StatusMark state={state} />
            </Specimen>
          ))}
        </SpecimenGrid>
      </SpecimenBlock>
      <SpecimenBlock note="The one pill: a page's head, beside its name." title="StatePill">
        <SpecimenGrid size="md">
          {STATES.map((state) => (
            <Specimen key={state.word} label={`tone="${state.tone}"`}>
              <StatePill state={state} />
            </Specimen>
          ))}
        </SpecimenGrid>
      </SpecimenBlock>
      <SpecimenBlock title="In place">
        <SpecimenGrid size="lg">
          <Specimen label="A place's row" note="state · version · change · when">
            <Card className="w-full max-w-[32rem]" size="rows">
              <Row
                line={
                  <span className="flex flex-wrap items-baseline gap-x-1.5">
                    <StatusMark state={STATES[3]!} />
                    <span aria-hidden="true">·</span>
                    <span>Nov 7</span>
                  </span>
                }
                size="sm"
                title="Production"
              />
            </Card>
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
    </Specimens>
  ),
});
