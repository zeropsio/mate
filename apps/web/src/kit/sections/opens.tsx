import { FoldButton, InlineFold, OpensSign } from "~/components/ui/opens";
import { Text } from "~/components/ui/text";

import { defineKitSection } from "../kitSection";
import { Specimen, SpecimenBlock, SpecimenGrid, Specimens } from "../Specimen";

export default defineKitSection({
  id: "opens",
  title: "Folds and row signs",
  purpose:
    "What says that something opens: a fold is a grey word that turns its ⌄ over, a row that opens ends in ›.",
  group: "Chosen",
  kind: "Actions",
  source: "apps/web/src/components/ui/opens.tsx",
  render: () => (
    <Specimens>
      <SpecimenBlock title="A fold">
        <SpecimenGrid size="lg">
          <Specimen label="<FoldButton>">
            <FoldButton open={false}>More settings</FoldButton>
          </Specimen>
          <Specimen label="<FoldButton open>">
            <FoldButton open>Hide settings</FoldButton>
          </Specimen>
          <Specimen label="<InlineFold>" note="in a line of text">
            <InlineFold open={false}>Details</InlineFold>
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
      <SpecimenBlock title="A row that opens">
        <SpecimenGrid size="lg">
          <Specimen label="<OpensSign>" note="in the rows' end column">
            <span className="flex w-60 items-center justify-between gap-3">
              <Text render={<span />} variant="label">
                Simple weather dashboard
              </Text>
              <OpensSign />
            </span>
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
    </Specimens>
  ),
});
