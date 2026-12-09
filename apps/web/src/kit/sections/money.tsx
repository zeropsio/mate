import { MoneyFigure, MoneyRow } from "~/components/ui/money";

import { defineKitSection } from "../kitSection";
import { Specimen, SpecimenBlock, SpecimenGrid, Specimens } from "../Specimen";

export default defineKitSection({
  id: "money",
  title: "Money",
  purpose:
    "What something cost, in one of two sizes: a card's figure with its cents smaller and quiet, or a row's figure at the row's size with its digits aligned.",
  group: "Chosen",
  kind: "Labels",
  source: "apps/web/src/components/ui/money.tsx",
  render: () => (
    <Specimens>
      <SpecimenBlock title="Sizes">
        <SpecimenGrid size="lg">
          <Specimen label="<MoneyFigure>" note="a card's total">
            <MoneyFigure usd={64.3} />
          </Specimen>
          <Specimen label="<MoneyRow>" note="a row's cost">
            <MoneyRow usd={44.62} />
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
    </Specimens>
  ),
});
