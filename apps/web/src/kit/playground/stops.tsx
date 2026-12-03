import { Stops, type StopsTone } from "~/components/ui/stops";

import { definePlayground, jsxCode, jsxElement } from "../kitPlayground";
import { variantsOf } from "../specimenLabel";

const LIFE = ["Not started", "Working on", "Checked", "Merged", "Live"] as const;
const AT = ["-1", "0", "1", "2", "3", "4"] as const;
const TONES = variantsOf<StopsTone>({
  neutral: true,
  info: true,
  success: true,
  warning: true,
  danger: true,
});

export default definePlayground({
  section: "stops",
  name: "Stops",
  imports: 'import { Stops } from "~/components/ui/stops";',
  controls: {
    at: { kind: "enum", options: AT, note: "the stop it stands at; -1 before the first" },
    tone: { kind: "enum", options: TONES, note: "its state's ink at that stop" },
    pulse: { kind: "boolean", note: "breathes while work runs there" },
    strong: { kind: "boolean", note: "its words wait on the reader" },
    labelled: { kind: "boolean", note: "every stop named under its mark" },
    words: { kind: "text", note: "where it stands, in a few words" },
  },
  initial: {
    at: "1",
    tone: "info",
    pulse: true,
    strong: false,
    labelled: false,
    words: "Sol is at work",
  },
  render: ({ at, tone, pulse, strong, labelled, words }) => (
    <div className="w-96">
      <Stops
        at={Number(at)}
        labelled={labelled}
        pulse={pulse}
        stops={LIFE}
        strong={strong}
        tone={tone}
        words={words === "" ? undefined : words}
      />
    </div>
  ),
  jsx: ({ at, tone, pulse, strong, labelled, words }) =>
    jsxElement(
      "Stops",
      {
        stops: jsxCode("LIFE"),
        at: Number(at),
        tone,
        pulse,
        strong,
        labelled,
        words: words === "" ? undefined : words,
      },
      undefined,
      { tone: "neutral", pulse: false, strong: false, labelled: false },
    ),
  usage: {
    do: [
      "Draw where a thing stands on a fixed way it always walks: a task from the Board to Live.",
      "Give it its state's words beside the line, and the one fact under them as `fact`.",
      "Name every stop under its mark where the thing is opened and there is room.",
    ],
    dont: [
      "Draw a run of dots and lines by hand.",
      "Show steps a person works through in a form: that is StepNumber.",
      "Show a quantity against its limit: that is a Meter.",
    ],
  },
});
