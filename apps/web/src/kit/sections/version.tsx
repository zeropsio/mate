import { Version } from "~/components/ui/version";

import { defineKitSection } from "../kitSection";
import { Specimen, SpecimenBlock, SpecimenGrid, Specimens } from "../Specimen";

export default defineKitSection({
  id: "version",
  title: "Version",
  purpose:
    "A release's tag in a line of words: the words' own face and size, medium, even figures, in the foreground, before the change it brought. The same in a row, a page's head and a release list.",
  group: "Chosen",
  kind: "Labels",
  source: "apps/web/src/components/ui/version.tsx",
  render: () => (
    <Specimens>
      <SpecimenBlock title="In a line">
        <SpecimenGrid size="lg">
          <Specimen label="<Version>" note="version · change · when">
            <span className="flex flex-wrap items-baseline gap-x-1.5 text-body text-muted-foreground">
              <Version>v1.0.6</Version>
              <span aria-hidden="true">·</span>
              <span>“Add sitemap.xml”</span>
              <span aria-hidden="true">·</span>
              <span>Nov 25</span>
            </span>
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
    </Specimens>
  ),
});
