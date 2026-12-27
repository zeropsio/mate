import { PanelRightIcon } from "lucide-react";

import { Badge } from "~/components/ui/badge";

import { defineExamplePlayground } from "../kitPlayground";

const TONES = ["neutral", "info", "success", "warning", "danger"] as const;
const FORMS = ["pill", "count", "dot"] as const;
const CORNERS = ["none", "out", "in"] as const;

export default defineExamplePlayground({
  section: "badge",
  name: "Badge",
  imports: 'import { Badge } from "~/components/ui/badge";',
  controls: {
    tone: { kind: "enum", options: TONES, note: "meaning, never decoration" },
    form: { kind: "enum", options: FORMS, note: "a word, a number, or a status dot before words" },
    pulse: { kind: "boolean", note: "dot: it breathes while work runs" },
    hollow: {
      kind: "boolean",
      note: "dot: its ring only, nothing there yet, or at rest; count: its hairline only, waiting its turn",
    },
    door: { kind: "boolean", note: "pill: it opens what it names, its hairline firms on hover" },
    corner: {
      kind: "enum",
      options: CORNERS,
      note: "count: on a control's corner; out grows into free room after it, in back over it",
    },
    children: { kind: "text", note: "a short word, or a number" },
  },
  initial: {
    tone: "success",
    form: "pill",
    pulse: false,
    hollow: false,
    door: false,
    corner: "none",
    children: "Running",
  },
  example: ({ tone, form, pulse, hollow, door, corner, children }) => {
    const label = tone === "neutral" ? { children } : { tone, children };
    if (form === "pill") return { ...label, ...(door && { door }) };
    const ring = hollow && { hollow };
    if (form === "dot") return { ...label, dot: true, pulse, ...ring };
    return corner === "none"
      ? { ...label, count: true, ...ring }
      : { ...label, count: true, corner };
  },
  preview: (props) => {
    const badge = <Badge {...props} />;
    if (!("count" in props)) return badge;
    return "corner" in props ? (
      <span className="relative inline-flex size-8 items-center justify-center rounded-control bg-muted text-muted-foreground">
        <PanelRightIcon aria-hidden="true" className="size-4" />
        {badge}
      </span>
    ) : (
      <span className="flex items-center gap-2 font-medium text-body">
        Changes
        {badge}
      </span>
    );
  },
  usage: {
    do: [
      "Use danger for what broke and to name Production.",
      "Give a dot without words an aria-label.",
      "Keep it to a word or a count beside the thing it describes.",
      "Say a number with the count form: beside a title, or on a control's corner.",
    ],
    dont: [
      "Make it a Button: a label never reads as a press; one that opens what it names is a door.",
      "Pick a tone for its colour; each tone carries a meaning.",
    ],
  },
});
