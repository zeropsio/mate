import { useState } from "react";

import { ScrubField } from "~/components/ui/scrub-field";

import { definePlayground } from "../kitPlayground";

const UNITS = ["px", "%", "deg", "none"] as const;

function Live({
  label,
  unit,
  mixed,
  disabled,
}: {
  readonly label: string;
  readonly unit: string;
  readonly mixed: boolean;
  readonly disabled: boolean;
}) {
  const [value, setValue] = useState<string>(unit === "none" ? "1.5" : `16${unit}`);
  const [preview, setPreview] = useState<string | null>(null);
  return (
    <div className="w-32">
      <ScrubField
        disabled={disabled}
        label={label}
        name="Size"
        onCommit={setValue}
        onPreview={setPreview}
        unit={unit === "none" ? "" : unit}
        value={mixed ? null : (preview ?? value)}
      />
    </div>
  );
}

export default definePlayground({
  section: "scrub-field",
  name: "ScrubField",
  imports: 'import { ScrubField } from "~/components/ui/scrub-field";',
  controls: {
    label: { kind: "text", note: "the letter dragged to scrub" },
    unit: { kind: "enum", options: UNITS, note: "what a bare number takes" },
    mixed: { kind: "boolean", note: "the selected things differ" },
    disabled: { kind: "boolean" },
  },
  initial: { label: "W", unit: "px", mixed: false, disabled: false },
  render: ({ label, unit, mixed, disabled }) => (
    <Live disabled={disabled} key={unit} label={label} mixed={mixed} unit={unit} />
  ),
  jsx: ({ label, unit, mixed, disabled }) =>
    `<ScrubField label=${JSON.stringify(label)} name="Size" unit=${JSON.stringify(unit === "none" ? "" : unit)} value={${mixed ? "null" : "value"}}${disabled ? " disabled" : ""} onCommit={setValue} onPreview={setPreview} />`,
  usage: {
    do: [
      "Use it in a property panel where many numbers stand in rows: a design's inspector.",
      "Show a preview through onPreview while the label is dragged and write once on onCommit.",
    ],
    dont: [
      "Use it in a form a person fills once: that is a NumberField or an Input.",
      "Show Mixed yourself: pass null.",
    ],
  },
});
