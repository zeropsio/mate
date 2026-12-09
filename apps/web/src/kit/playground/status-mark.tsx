import { StatePill, StatusMark, type StatusTone } from "~/components/ui/status-mark";

import { definePlayground, jsxCode, jsxElement } from "../kitPlayground";
import { variantsOf } from "../specimenLabel";

const TONES = variantsOf<StatusTone>({
  success: true,
  info: true,
  warning: true,
  danger: true,
  neutral: true,
});

export default definePlayground({
  section: "status-mark",
  name: "StatusMark",
  imports: 'import { StatePill, StatusMark } from "~/components/ui/status-mark";',
  controls: {
    form: { kind: "enum", options: ["mark", "pill"], note: "mark in a row, pill in a page's head" },
    tone: { kind: "enum", options: TONES, note: "red only when it failed" },
    moving: { kind: "boolean", note: "breathes while work runs" },
  },
  initial: { form: "mark", tone: "success", moving: false },
  render: ({ form, tone, moving }) =>
    form === "mark" ? (
      <StatusMark state={{ word: "Running", tone, moving }} />
    ) : (
      <StatePill state={{ word: "Running", tone, moving }} />
    ),
  jsx: ({ form, tone, moving }) =>
    jsxElement(form === "mark" ? "StatusMark" : "StatePill", {
      state: jsxCode(`{ word: "Running", tone: "${tone}"${moving ? ", moving: true" : ""} }`),
    }),
  usage: {
    do: [
      "Say a place's, a release's or a Draft's state in a row with StatusMark.",
      "Say the state of the thing a page is about once, in its head, with StatePill.",
    ],
    dont: [
      "Draw a dot and a word by hand.",
      "Put a pill in a row: a row's state is a StatusMark.",
      "Truncate the word: it wraps.",
    ],
  },
});
