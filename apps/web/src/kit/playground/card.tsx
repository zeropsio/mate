import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";

import { definePlayground, jsxElement } from "../kitPlayground";

export default definePlayground({
  section: "card",
  name: "Card",
  imports: 'import { Card } from "~/components/ui/card";',
  controls: {
    variant: {
      kind: "enum",
      options: [
        "default",
        "flat",
        "flush",
        "inset",
        "well",
        "bed",
        "sheet",
        "slot",
        "wash",
        "sticky",
        "float",
      ],
      note: "flat is the app's; flush reaches both edges in a narrow container; inset a small well, well the one a working area stands in, bed the one a picture stands in on a wash card; sheet a card standing alone among its kind; slot a place not filled yet; wash a card that stands out in its tone; sticky a note on a canvas in its paint; float a panel over a working canvas",
    },
    paint: {
      kind: "enum",
      options: ["amber", "olive", "sky", "rose", "violet", "slate"],
      note: "a sticky card's colour, picked by its writer",
    },
    size: {
      kind: "enum",
      options: ["none", "sm", "md", "rows"],
      note: "its padding; rows: around rows that light their own ground",
    },
    tone: {
      kind: "enum",
      options: ["default", "ok", "busy", "attention", "failed", "mate"],
      note: "the state of what it holds, on its hairline (and a wash card's ground); mate is no state: Mate's own part of the product",
    },
    action: { kind: "boolean", note: "a press at its end" },
  },
  initial: { variant: "flat", size: "md", tone: "default", paint: "amber", action: true },
  render: ({ variant, size, tone, paint, action }) => (
    <div className="w-80 @container">
      <Card paint={paint} size={size} tone={tone} variant={variant}>
        <span className="font-semibold text-emphasis">Production</span>
        <span className="text-body text-muted-foreground">3 services, all running.</span>
        {action ? (
          <span>
            <Button size="sm" variant="secondary">
              Open
            </Button>
          </span>
        ) : null}
      </Card>
    </div>
  ),
  jsx: ({ variant, size, tone, paint, action }) =>
    jsxElement(
      "Card",
      { variant, size, tone, ...(variant === "sticky" ? { paint } : {}) },
      [
        "<span>Production</span>",
        "<span>3 services, all running.</span>",
        action ? '<Button size="sm" variant="secondary">Open</Button>' : "",
      ]
        .filter((part) => part !== "")
        .join("\n"),
      { variant: "default", size: "none", tone: "default" },
    ),
  usage: {
    do: [
      "Use flat on a page: a hairline and the card ground, no shadow.",
      "Set a card inside another apart with inset: depth shows as tint.",
      "Give the one next step on a surface a wash card; tone a card by what it holds.",
    ],
    dont: ["Stack a list of cards where rows would do.", "Add a second border inside a card."],
  },
});
