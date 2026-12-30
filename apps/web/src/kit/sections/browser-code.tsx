import { BrowserCode } from "~/components/ui/browser-code";
import { defineKitSection } from "../kitSection";
import { Specimen, SpecimenBlock, SpecimenGrid, Specimens } from "../Specimen";

export default defineKitSection({
  id: "browser-code",
  title: "BrowserCode",
  purpose: "The code a person compares in two browsers.",
  group: "Kit",
  kind: "Data",
  source: "apps/web/src/components/ui/browser-code.tsx",
  render: () => (
    <Specimens>
      <SpecimenBlock title="Compare six digits">
        <SpecimenGrid>
          <Specimen label="Known browser">
            <BrowserCode code="012345" />
          </Specimen>
          <Specimen label="New browser">
            <BrowserCode code="012345" />
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
    </Specimens>
  ),
});
