import { useState } from "react";

import { ColorPicker } from "~/components/ui/color-picker";

import { definePlayground } from "../kitPlayground";

const STARTS = [
  "#4f46e5",
  "rgb(16 185 129)",
  "hsl(38 92% 50%)",
  "oklch(62% 0.2 25 / 70%)",
] as const;

function Live({ start, swatches }: { readonly start: string; readonly swatches: boolean }) {
  const [value, setValue] = useState(start);
  return (
    <ColorPicker
      onValueChange={setValue}
      onValueCommit={setValue}
      {...(swatches
        ? {
            swatches: [
              {
                label: "In this design",
                colors: [{ value: "#0f172a" }, { value: "#f8fafc" }, { value: "#f59e0b" }],
              },
            ],
          }
        : {})}
      value={value}
    />
  );
}

export default definePlayground({
  section: "color-picker",
  name: "ColorPicker",
  imports: 'import { ColorPicker } from "~/components/ui/color-picker";',
  controls: {
    value: { kind: "enum", options: STARTS, note: "the colour it opens on; its format is kept" },
    swatches: { kind: "boolean", note: "colours to pick in one press" },
  },
  initial: { value: "#4f46e5", swatches: true },
  render: ({ value, swatches }) => <Live key={value} start={value} swatches={swatches} />,
  jsx: ({ value, swatches }) =>
    `<ColorPicker value=${JSON.stringify(value)}${swatches ? " swatches={groups}" : ""} onValueChange={setPreview} onValueCommit={setValue} />`,
  usage: {
    do: [
      "Open it in a Popover from a ColorSwatch beside the value.",
      "Put the design's variables first among the swatches, then the colours already used.",
    ],
    dont: ["Use it to pick one of a few named looks: that is a RadioSwatch group."],
  },
});
