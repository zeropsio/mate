import { SlideGo } from "~/components/ui/slide-go";

import { defineKitSection } from "../kitSection";
import { Specimen, SpecimenBlock, SpecimenGrid, Specimens } from "../Specimen";

const STATES = [
  { label: "at rest", props: {} },
  { label: "held", props: { held: true } },
  { label: "reading", props: { reading: "Reading what production needs" } },
  { label: "run", props: { run: { words: "Building", beside: "0:42", at: 0.17, parts: 3 } } },
] as const;

export default defineKitSection({
  id: "slide-go",
  title: "Slide to go",
  purpose: "A one-way press made by sliding, for the one act that reaches everyone.",
  group: "Kit",
  kind: "Actions",
  source: "apps/web/src/components/ui/slide-go.tsx",
  render: () => (
    <Specimens>
      <SpecimenBlock title="States">
        <SpecimenGrid size="md">
          {STATES.map(({ label, props }) => (
            <Specimen key={label} label={label}>
              <div className="w-80 max-w-full">
                <SlideGo
                  label="Slide to release v0.4.2 to production"
                  onGo={() => {}}
                  words="slide to release"
                  {...props}
                />
              </div>
            </Specimen>
          ))}
        </SpecimenGrid>
      </SpecimenBlock>
    </Specimens>
  ),
});
