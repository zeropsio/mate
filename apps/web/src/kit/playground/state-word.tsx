import { StateWord, type StateWordTone } from "~/components/ui/state-word";

import { definePlayground, jsxElement } from "../kitPlayground";
import { variantsOf } from "../specimenLabel";

const TONES = variantsOf<StateWordTone>({
  neutral: true,
  info: true,
  warning: true,
  danger: true,
});

export default definePlayground({
  section: "state-word",
  name: "StateWord",
  imports: 'import { StateWord } from "~/components/ui/state-word";',
  controls: {
    tone: { kind: "enum", options: TONES, note: "warning only when it waits on the reader" },
    pulse: { kind: "boolean", note: "breathes while something runs" },
    word: { kind: "text", note: "the state's words, from its answer" },
  },
  initial: { tone: "warning", pulse: false, word: "Waits on you" },
  render: ({ tone, pulse, word }) => (
    <StateWord pulse={pulse} tone={tone}>
      {word}
    </StateWord>
  ),
  jsx: ({ tone, pulse, word }) => jsxElement("StateWord", { tone, pulse }, word, { pulse: false }),
  usage: {
    do: [
      "Draw a row's, a card's or Needs you's state from its answer's words and tone.",
      "Pulse it only while the work it names runs.",
    ],
    dont: [
      "Write a state's words in a component.",
      "Mark a problem with a coloured edge: the word and its dot say it.",
    ],
  },
});
