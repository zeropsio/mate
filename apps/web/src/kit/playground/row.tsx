import { ServerIcon } from "lucide-react";

import { Badge } from "~/components/ui/badge";
import { Row } from "~/components/ui/row";

import { definePlayground, jsxElement } from "../kitPlayground";

const SIZES = ["xs", "sm", "touch", "md", "lg", "lg-line"] as const;

export default definePlayground({
  section: "row",
  name: "Row",
  imports: 'import { Row } from "~/components/ui/row";',
  controls: {
    size: { kind: "enum", options: SIZES, note: "follows what the row leads with" },
    title: { kind: "text" },
    line: { kind: "text", note: "one muted line under the title" },
    holdLine: { kind: "boolean", note: "keep the two-line height when the line is empty" },
    meta: { kind: "text", note: "a time, a count, a state's word" },
    lead: { kind: "boolean", note: "an icon or a face" },
    badge: { kind: "boolean", note: "badges give way before the title" },
    strong: { kind: "boolean", note: "something on the row is unseen" },
    titleWraps: { kind: "boolean", note: "a title read whole: wraps instead of being cut" },
    pressable: { kind: "boolean", note: "the whole row opens something; lit under the pointer" },
    picked: { kind: "boolean", note: "the one its list shows now: the picked ground" },
  },
  initial: {
    size: "md",
    title: "storefront",
    line: "Node.js 22 · deployed from the merged code",
    holdLine: false,
    meta: "2 min ago",
    lead: true,
    badge: true,
    strong: false,
    titleWraps: false,
    pressable: true,
    picked: false,
  },
  render: ({
    size,
    title,
    line,
    holdLine,
    meta,
    lead,
    badge,
    strong,
    titleWraps,
    pressable,
    picked,
  }) => (
    <div className="w-full max-w-96">
      <Row
        badges={badge ? <Badge tone="success">Running</Badge> : undefined}
        holdLine={holdLine}
        lead={lead ? <ServerIcon aria-hidden="true" /> : undefined}
        line={line === "" ? undefined : line}
        meta={meta === "" ? undefined : meta}
        picked={picked}
        pressable={pressable}
        size={size}
        strong={strong}
        title={title}
        titleWraps={titleWraps}
      />
    </div>
  ),
  jsx: ({
    size,
    title,
    line,
    holdLine,
    meta,
    lead,
    badge,
    strong,
    titleWraps,
    pressable,
    picked,
  }) =>
    jsxElement(
      "Row",
      {
        size,
        title,
        line: line === "" ? undefined : line,
        holdLine,
        meta: meta === "" ? undefined : meta,
        strong,
        titleWraps,
        pressable,
        picked,
        "lead={<ServerIcon />}": lead ? true : undefined,
        'badges={<Badge tone="success">Running</Badge>}': badge ? true : undefined,
      },
      undefined,
      {
        size: "md",
        holdLine: false,
        strong: false,
        titleWraps: false,
        pressable: false,
        picked: false,
      },
    ),
  usage: {
    do: [
      "Use a Row for every list's row: one leading mark, the title, its badges, meta at the end.",
      "Use xs in a tree or a dense list.",
      "Say a state once in a row: its mark and its words together.",
      "Mark the one a list shows now (the tab open, the take on stage) with picked.",
      "Use externalHref for a whole row that opens a site in a new tab.",
      "Use the control slot for a switch and controlStays to keep it beside the title.",
      "Use reading for a chart or meters below the title, and holdLine when a text line can come and go.",
      "Use a List inside the card to draw the dividers between rows.",
    ],
    dont: [
      "Wrap each row in a card: rows, not cards.",
      "Put more than one muted line under the title.",
      "Draw a row's hover or picked ground on a wrapper around it: that is pressable and picked.",
      "Mark a chosen value with picked: a value's choice is a RadioRow or a check box.",
    ],
  },
});
