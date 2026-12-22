import type { FaceClusterSize } from "~/components/zerops/primitives";

import { CrewmatesMark } from "../CrewmatesMark";
import { defineKitSection } from "../kitSection";
import { Specimen, SpecimenBlock, SpecimenGrid, Specimens } from "../Specimen";
import { specimenLabel } from "../specimenLabel";

const SIZES: ReadonlyArray<FaceClusterSize> = [36, 32, 20, 16];

function FaceClusterSpecimens() {
  return (
    <Specimens>
      <SpecimenBlock
        note="One centred, two side by side, three as a triangle, the first on top; past three, the count beside it."
        title="Faces"
      >
        <SpecimenGrid>
          <Specimen label={specimenLabel({ faces: 1, size: 32 })}>
            <CrewmatesMark who={["theo"]} />
          </Specimen>
          <Specimen label={specimenLabel({ faces: 2, size: 32 })}>
            <CrewmatesMark who={["ines", "theo"]} />
          </Specimen>
          <Specimen label={specimenLabel({ faces: 3, size: 32 })}>
            <CrewmatesMark who={["ines", "theo", "mira"]} />
          </Specimen>
          <Specimen label={specimenLabel({ faces: 3, size: 32 })} note="Five crewmates: +2 beside">
            <CrewmatesMark who={["ines", "theo", "mira", "pax", "nell"]} />
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
      <SpecimenBlock
        note="Someone it stands for works: the turning ring around it. Someone asks you: the dot in its corner."
        title="At work, asking"
      >
        <SpecimenGrid>
          <Specimen label={specimenLabel({ works: true, size: 32 })}>
            <CrewmatesMark who={["ines", "theo", "mira"]} works />
          </Specimen>
          <Specimen label={specimenLabel({ asks: true, size: 32 })}>
            <CrewmatesMark asks who={["ines", "theo", "mira"]} />
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
      <SpecimenBlock
        note="36 the menu's project row, 32 a card, 20 the top bar, a row or a sheet, 16 a project in a row."
        title="Sizes"
      >
        <SpecimenGrid>
          {SIZES.map((size) => (
            <Specimen key={size} label={specimenLabel({ size })}>
              <CrewmatesMark size={size} who={["ines", "theo", "mira"]} works />
            </Specimen>
          ))}
        </SpecimenGrid>
      </SpecimenBlock>
    </Specimens>
  );
}

export default defineKitSection({
  id: "face-cluster",
  title: "FaceCluster",
  purpose:
    "Several Mates as one mark: a project's in the menu, one of a Mate's crews in the top bar and its card.",
  group: "Chosen",
  kind: "Identity",
  source: "apps/web/src/components/zerops/primitives/FaceCluster.tsx",
  render: () => <FaceClusterSpecimens />,
});
