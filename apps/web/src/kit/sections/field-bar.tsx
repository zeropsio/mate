import { DiamondIcon, EllipsisIcon, UnlinkIcon } from "lucide-react";

import { Button } from "~/components/ui/button";
import { ColorSwatch } from "~/components/ui/color-picker";
import { FieldBar, FieldBarInput, FieldBarPress } from "~/components/ui/field-bar";
import { ScrubField } from "~/components/ui/scrub-field";

import { defineKitSection } from "../kitSection";
import { Specimen, SpecimenBlock, SpecimenGrid, Specimens } from "../Specimen";

export default defineKitSection({
  id: "field-bar",
  title: "FieldBar",
  purpose:
    "One bar across a row of a dense property panel for a value of several parts: a colour, a variable, an item of a list.",
  group: "Kit",
  kind: "Fields",
  source: "apps/web/src/components/ui/field-bar.tsx",
  render: () => (
    <Specimens>
      <SpecimenBlock title="What it holds">
        <SpecimenGrid size="md">
          <Specimen label="a colour: swatch, characters, opacity">
            <div className="w-60">
              <FieldBar>
                <FieldBarPress aria-label="Pick a colour" className="flex-none">
                  <ColorSwatch value="#2d6a4f" />
                </FieldBarPress>
                <FieldBarInput aria-label="Colour" defaultValue="2D6A4F" font="mono" />
                <span className="w-11 shrink-0">
                  <ScrubField
                    bare
                    label={null}
                    name="Opacity"
                    onCommit={() => {}}
                    quiet
                    unit="%"
                    value="100%"
                  />
                </span>
              </FieldBar>
            </div>
          </Specimen>
          <Specimen label="a variable: its name, and the press that lets it go">
            <div className="w-28">
              <FieldBar>
                <FieldBarPress flush>
                  <span className="flex w-6 justify-center text-info">
                    <DiamondIcon className="size-3" />
                  </span>
                  <span className="truncate">radius card</span>
                </FieldBarPress>
                <Button aria-label="Detach the variable" size="icon-xs" variant="ghost">
                  <UnlinkIcon />
                </Button>
              </FieldBar>
            </div>
          </Specimen>
          <Specimen label="an item of a list, its own press at its end">
            <div className="w-60">
              <FieldBar>
                <FieldBarPress>
                  <ColorSwatch value="linear-gradient(135deg,#cfe3d4,#efe5cf)" />
                  <span className="truncate">3 stops</span>
                </FieldBarPress>
                <Button aria-label="More" size="icon-xs" variant="ghost">
                  <EllipsisIcon />
                </Button>
              </FieldBar>
            </div>
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
    </Specimens>
  ),
});
