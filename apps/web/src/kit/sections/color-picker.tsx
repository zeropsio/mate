import { useState } from "react";

import { ColorPicker, ColorSwatch } from "~/components/ui/color-picker";

import { defineKitSection } from "../kitSection";
import { Specimen, SpecimenBlock, SpecimenGrid, Specimens } from "../Specimen";

const SWATCHES = [
  {
    label: "Variables",
    colors: [
      { value: "var(--color-brand)", drawn: "#4f46e5", name: "brand" },
      { value: "var(--color-ink)", drawn: "#0f172a", name: "ink" },
      { value: "var(--color-paper)", drawn: "#f8fafc", name: "paper" },
    ],
  },
  {
    label: "In this design",
    colors: [{ value: "#f59e0b" }, { value: "#10b981" }, { value: "rgb(239 68 68 / 60%)" }],
  },
];

function Sample({ start }: { readonly start: string }) {
  const [value, setValue] = useState(start);
  return (
    <div className="flex flex-col gap-2">
      <ColorPicker
        onValueChange={setValue}
        onValueCommit={setValue}
        swatches={SWATCHES}
        value={value}
      />
      <span className="flex items-center gap-2 font-mono text-2xs">
        <ColorSwatch value={value} />
        {value}
      </span>
    </div>
  );
}

export default defineKitSection({
  id: "color-picker",
  title: "ColorPicker",
  purpose:
    "A colour picked by eye, typed in hex, RGB, HSL or OKLCH, or picked from a design's swatches.",
  group: "Kit",
  kind: "Fields",
  source: "apps/web/src/components/ui/color-picker.tsx",
  render: () => (
    <Specimens>
      <SpecimenBlock title="Formats">
        <SpecimenGrid size="md">
          <Specimen label='value="#4f46e5"'>
            <Sample start="#4f46e5" />
          </Specimen>
          <Specimen label='value="oklch(70% 0.15 160 / 80%)"'>
            <Sample start="oklch(70% 0.15 160 / 80%)" />
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
      <SpecimenBlock title="ColorSwatch">
        <SpecimenGrid size="sm">
          {(["sm", "md"] as const).map((size) => (
            <Specimen key={size} label={`size="${size}"`}>
              <span className="flex gap-1.5">
                <ColorSwatch size={size} value="#4f46e5" />
                <ColorSwatch size={size} value="rgb(239 68 68 / 40%)" />
                <ColorSwatch size={size} value="#ffffff" />
              </span>
            </Specimen>
          ))}
        </SpecimenGrid>
      </SpecimenBlock>
    </Specimens>
  ),
});
