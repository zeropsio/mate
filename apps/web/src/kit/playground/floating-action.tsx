import { ArrowDownIcon } from "lucide-react";

import { Dot } from "~/components/ui/dot";
import { FloatingAction } from "~/components/ui/floating-action";

import { definePlayground, jsxElement } from "../kitPlayground";

export default definePlayground({
  section: "floating-action",
  name: "FloatingAction",
  imports: 'import { FloatingAction } from "~/components/ui/floating-action";',
  controls: {
    shown: { kind: "boolean", note: "it rises in and sinks out instead of mounting" },
    label: { kind: "text", note: "what it does, for the reader" },
    words: { kind: "text", note: "words make it a pill with a mark; empty, it is its icon alone" },
  },
  initial: { shown: true, label: "Scroll to end", words: "" },
  render: ({ shown, label, words }) => (
    <FloatingAction
      label={label}
      mark={words === "" ? undefined : <Dot tone="warning" />}
      onClick={() => undefined}
      shown={shown}
      words={words === "" ? undefined : words}
    >
      <ArrowDownIcon aria-hidden="true" />
    </FloatingAction>
  ),
  jsx: ({ shown, label, words }) =>
    jsxElement(
      "FloatingAction",
      words === "" ? { label, shown } : { label, shown, words },
      "<ArrowDownIcon />",
    ),
  usage: {
    do: [
      "Float the one press a scrolling surface needs back over it: the way to its end.",
      "Place it from its parent, beside the content rather than on its words.",
      "Keep it in the document and let shown ease it in and out.",
      "Give it words only for a way to something the words name (the card that waits further up).",
    ],
    dont: [
      "Show a row's or a card's tools on its hover with it: those belong to the row or the card.",
      "Put it over a picture on the dark stage: that is DialogMediaStep or the scrim button.",
      "Give it a sentence: its words are a title or a count, on one line.",
    ],
  },
});
