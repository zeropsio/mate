import { SlideGo } from "~/components/ui/slide-go";

import { definePlayground } from "../kitPlayground";

export default definePlayground({
  section: "slide-go",
  name: "SlideGo",
  imports: 'import { SlideGo } from "~/components/ui/slide-go";',
  controls: {
    words: { kind: "text", note: "what the track says" },
    held: { kind: "boolean", note: "something is missing first" },
    busy: { kind: "boolean", note: "the act is on its way" },
  },
  initial: { words: "slide to release", held: false, busy: false },
  render: ({ words, held, busy }) => (
    <div className="w-80">
      <SlideGo
        run={busy ? { words: "Building", beside: "0:42", at: 0.17, parts: 3 } : undefined}
        held={held}
        label="Slide to release v0.4.2 to production"
        onGo={() => {}}
        words={words}
      />
    </div>
  ),
  jsx: ({ words, held, busy }) =>
    `<SlideGo label="Slide to release v0.4.2 to production" words=${JSON.stringify(words)}${held ? " held" : ""}${busy ? ' run={{ words: "Building", beside: "0:42", at: 0.17, parts: 3 }}' : ""} onGo={release} />`,
  usage: {
    do: [
      "Use it for the one act that reaches everyone at once: a release to production.",
      "Say beside it what it waits on while it is held.",
    ],
    dont: ["Use it to confirm a deletion: that is a SlideConfirm, which a second press follows."],
  },
});
