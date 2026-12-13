import { QuoteIcon } from "lucide-react";

import { Chip } from "~/components/ui/chip";

import { defineKitSection } from "../kitSection";
import { Specimen, SpecimenBlock, SpecimenGrid, Specimens } from "../Specimen";

function ChipSpecimens() {
  return (
    <Specimens>
      <SpecimenBlock
        note="What a place or a work holds, as a short code beside it: one look in the app bar, the project's places, the Board and the sheets."
        title="Forms"
      >
        <SpecimenGrid size="md">
          <Specimen label='form="version"' note="What runs there now">
            <Chip>v0.4.1</Chip>
          </Specimen>
          <Specimen label='form="next" count={3}' note="The next release and how many wait for it">
            <Chip count={3} form="next">
              v0.4.2
            </Chip>
          </Specimen>
          <Specimen label='form="change"' note="A change's number">
            <Chip form="change">#13</Chip>
          </Specimen>
          <Specimen
            label='form="change" ink={{ stop: 2 }}'
            note="A change's number in its phase's ink"
          >
            <Chip form="change" ink={{ stop: 2 }}>
              #15
            </Chip>
          </Specimen>
          <Specimen label='form="mark"' note="What a work is known by before it has a number">
            <Chip form="mark" muted>
              <QuoteIcon aria-hidden="true" />
            </Chip>
          </Specimen>
          <Specimen label="muted" note="What a place runs that is not the subject">
            <Chip muted>release/4.13</Chip>
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
    </Specimens>
  );
}

export default defineKitSection({
  id: "chip",
  title: "Chip",
  purpose: "A version, the next release with its count, or a change's number, beside its thing.",
  group: "Kit",
  kind: "Labels",
  source: "apps/web/src/components/ui/chip.tsx",
  render: () => <ChipSpecimens />,
});
