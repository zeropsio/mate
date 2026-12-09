import { Chip } from "~/components/ui/chip";

import { definePlayground, jsxElement } from "../kitPlayground";

const FORMS = ["version", "next", "change"] as const;
const TEXT = { version: "v0.4.1", next: "v0.4.2", change: "#13" } as const;

export default definePlayground({
  section: "chip",
  name: "Chip",
  imports: 'import { Chip } from "~/components/ui/chip";',
  controls: {
    form: { kind: "enum", options: FORMS, note: "a version, the next release, a change's number" },
    muted: { kind: "boolean", note: "the secondary ink: not the subject" },
    count: { kind: "boolean", note: "how many wait for the next release, inside its outline" },
  },
  initial: { form: "version", muted: false, count: false },
  render: ({ form, muted, count }) => (
    <Chip count={count && form === "next" ? 3 : undefined} form={form} muted={muted}>
      {TEXT[form]}
    </Chip>
  ),
  jsx: ({ form, muted, count }) =>
    jsxElement(
      "Chip",
      { form, muted, ...(count && form === "next" ? { count: 3 } : {}) },
      TEXT[form],
      { form: "version", muted: false },
    ),
  usage: {
    do: [
      "Say a version, the next release with its count, or a change's number beside what holds it.",
    ],
    dont: [
      "Use it for a word or a state: that is a Badge.",
      "Make it a press: the row or the part it stands in is the press.",
    ],
  },
});
