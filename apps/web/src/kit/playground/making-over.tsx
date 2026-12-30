import { MakingOver } from "~/components/ui/making-over";

import { definePlayground, jsxCode, jsxElement } from "../kitPlayground";
import { MakingAction, MakingStage } from "../sections/making-over";

const STATES = ["making", "failed"] as const;

export default definePlayground({
  section: "making-over",
  name: "MakingOver",
  imports: 'import { MakingOver } from "~/components/ui/making-over";',
  controls: {
    state: {
      kind: "enum",
      options: STATES,
      note: "making: spinner and time; failed: the cause and its action",
    },
    small: { kind: "boolean", note: "a box too small for the words: a red mark opens them" },
    words: { kind: "text" },
  },
  initial: { state: "making", small: false, words: "0:14" },
  render: ({ state, small, words }) => (
    <MakingStage small={small}>
      <MakingOver action={<MakingAction />} state={state} words={words} />
    </MakingStage>
  ),
  jsx: ({ state, words }) =>
    jsxElement("MakingOver", { state, words, action: jsxCode("<Close /> <TryAgain />") }),
  usage: {
    do: [
      "Lay it over the very box a make fills, from the Mate taking it until the file stands.",
      "Keep a failure until somebody reads it: its Close and its Try again stand under the words.",
    ],
    dont: [
      "Say the wait in a sentence beside the box.",
      "Use it over a surface that cannot be used now: that is an Overlay veil.",
    ],
  },
});
