import { useState } from "react";
import { MoveHorizontalIcon, RotateCwIcon } from "lucide-react";

import { ScrubField } from "~/components/ui/scrub-field";

import { defineKitSection } from "../kitSection";
import { Specimen, SpecimenBlock, SpecimenGrid, Specimens } from "../Specimen";

function Sample(props: {
  readonly start: string | null;
  readonly name: string;
  readonly label: React.ReactNode;
  readonly unit?: string;
  readonly disabled?: boolean;
}) {
  const [value, setValue] = useState(props.start);
  const [preview, setPreview] = useState<string | null>(null);
  return (
    <div className="w-28">
      <ScrubField
        disabled={props.disabled ?? false}
        label={props.label}
        name={props.name}
        onCommit={setValue}
        onPreview={setPreview}
        unit={props.unit ?? "px"}
        value={preview ?? value}
      />
    </div>
  );
}

export default defineKitSection({
  id: "scrub-field",
  title: "ScrubField",
  purpose:
    "A number in a dense property panel: typed, summed, stepped with the arrows or scrubbed by its label.",
  group: "Kit",
  kind: "Fields",
  source: "apps/web/src/components/ui/scrub-field.tsx",
  render: () => (
    <Specimens>
      <SpecimenBlock title="Labels and units">
        <SpecimenGrid size="sm">
          <Specimen label='label="W" value="240px"'>
            <Sample label="W" name="Width" start="240px" />
          </Specimen>
          <Specimen label="an icon, unit deg">
            <Sample label={<RotateCwIcon />} name="Rotation" start="15deg" unit="deg" />
          </Specimen>
          <Specimen label='value="1.5rem"'>
            <Sample label={<MoveHorizontalIcon />} name="Gap" start="1.5rem" />
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
      <SpecimenBlock title="States">
        <SpecimenGrid size="sm">
          <Specimen label="value={null}: Mixed">
            <Sample label="H" name="Height" start={null} />
          </Specimen>
          <Specimen label="disabled">
            <Sample disabled label="X" name="X" start="24px" />
          </Specimen>
          <Specimen label="label={null}">
            <Sample label={null} name="Opacity" start="100%" unit="%" />
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
    </Specimens>
  ),
});
