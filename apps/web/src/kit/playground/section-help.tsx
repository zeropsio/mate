import { Card } from "~/components/ui/card";
import { Row } from "~/components/ui/row";
import { Section } from "~/components/ui/section";
import { SectionHelp } from "~/components/ui/section-help";

import { definePlayground, jsxCode, jsxElement } from "../kitPlayground";

const HREF = "https://docs.zerops.io";

export default definePlayground({
  section: "section-help",
  name: "SectionHelp",
  imports:
    'import { Section } from "~/components/ui/section";\nimport { SectionHelp } from "~/components/ui/section-help";',
  controls: {
    about: { kind: "text", note: "the section's title" },
    name: { kind: "text", note: "a word the title or its rows use" },
    line: { kind: "text", note: "what it is, in one sentence" },
    more: { kind: "text", note: "what the page outside Mate says" },
  },
  initial: {
    about: "Mates",
    name: "Mate",
    line: "A coding agent with its own workspace and one chat you come back to.",
    more: "The words Mate uses",
  },
  render: ({ about, name, line, more }) => (
    <div className="w-[28rem]">
      <Section
        help={
          <SectionHelp about={about} more={{ label: more, href: HREF }} words={[{ name, line }]} />
        }
        title={about}
      >
        <Card variant="flat">
          <Row line="Simple weather dashboard" title="Juno" />
        </Card>
      </Section>
    </div>
  ),
  jsx: ({ about, name, line, more }) =>
    jsxElement("SectionHelp", {
      about,
      more: jsxCode(JSON.stringify({ label: more, href: HREF })),
      words: jsxCode(JSON.stringify([{ name, line }])),
    }),
  usage: {
    do: [
      "Give it to a section whose title uses a word of ours that nobody can guess.",
      "Say each word in one sentence, with the mark its row wears.",
      "Link the one page that says the rest.",
    ],
    dont: [
      "Put it on every section: a title that says itself has none.",
      "Keep in it what a person needs to choose right: that stands on the row.",
      "Say in it why a press will not go, or what is wrong.",
    ],
  },
});
