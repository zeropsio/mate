import type { ComponentProps } from "react";
import { BoldIcon } from "lucide-react";

import { Toggle } from "~/components/ui/toggle";

import { defineKitSection } from "../kitSection";
import { Specimen, SpecimenBlock, SpecimenGrid, SpecimenMatrix, Specimens } from "../Specimen";
import { variantsOf } from "../specimenLabel";

type ToggleVariant = NonNullable<ComponentProps<typeof Toggle>["variant"]>;
type ToggleSize = NonNullable<ComponentProps<typeof Toggle>["size"]>;

const VARIANTS = variantsOf<ToggleVariant>({
  default: true,
  dense: true,
  ghost: true,
  inked: true,
  outline: true,
  pill: true,
  segmented: true,
  toolbar: true,
});
const SIZES = variantsOf<ToggleSize>({
  xs: true,
  sm: true,
  default: true,
  lg: true,
  compact: true,
  pill: true,
  segmented: true,
  "segmented-body": true,
  "segmented-sm": true,
  pad: true,
  dense: true,
});

function ToggleSpecimens() {
  return (
    <Specimens>
      <SpecimenBlock title="Variants and sizes">
        <SpecimenMatrix
          rowProp="variant"
          rows={VARIANTS}
          columnProp="size"
          columns={SIZES}
          render={(variant, size) => (
            <Toggle size={size} variant={variant}>
              Wrap
            </Toggle>
          )}
        />
      </SpecimenBlock>
      <SpecimenBlock title="States">
        <SpecimenMatrix
          rowProp="variant"
          rows={VARIANTS}
          columnProp="state"
          columns={["off", "defaultPressed", "disabled", "icon only"] as const}
          columnLabel={(state) =>
            state === "off" ? "(off)" : state === "icon only" ? "<BoldIcon /> alone" : state
          }
          render={(variant, state) =>
            state === "icon only" ? (
              <Toggle aria-label="Bold" variant={variant}>
                <BoldIcon />
              </Toggle>
            ) : (
              <Toggle
                defaultPressed={state === "defaultPressed"}
                disabled={state === "disabled"}
                variant={variant}
              >
                Wrap
              </Toggle>
            )
          }
        />
      </SpecimenBlock>
      <SpecimenBlock title="With an icon">
        <SpecimenGrid>
          <Specimen label='variant="outline" defaultPressed' note="An icon before its word">
            <Toggle defaultPressed variant="outline">
              <BoldIcon />
              Bold
            </Toggle>
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
    </Specimens>
  );
}

export default defineKitSection({
  id: "toggle",
  title: "Toggle",
  purpose: "A press that stays pressed: one setting, on or off.",
  group: "Kit",
  kind: "Actions",
  source: "apps/web/src/components/ui/toggle.tsx",
  render: () => <ToggleSpecimens />,
});
