import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Row } from "~/components/ui/row";
import { Section } from "~/components/ui/section";
import { StopGlyph } from "~/components/ui/stops";
import { PersonAvatar } from "~/components/zerops/primitives";

import { definePlayground, jsxCode, jsxElement } from "../kitPlayground";

/** Its heading's level: 2 on a page, 3 inside a sheet or a panel. */
const LEVELS = ["2", "3"] as const;
/** Where it stands: on a page, inside a surface, or over a group of rows on a page. */
const SIZES = ["page", "panel", "group"] as const;
const PEOPLE = [
  { name: "Petra Malá", role: "Owner" },
  { name: "Jan Svoboda", role: "Developer" },
  { name: "Chen Wei", role: "Guest" },
] as const;

export default definePlayground({
  section: "section",
  name: "Section",
  imports:
    'import { Section } from "~/components/ui/section";\nimport { StopGlyph } from "~/components/ui/stops";',
  controls: {
    title: { kind: "text", note: "names the rows under it" },
    mark: { kind: "boolean", note: "a place's mark before the title" },
    count: { kind: "text", note: "how many, beside the title" },
    action: { kind: "text", note: "its one action at the line's end; empty: none" },
    actionWraps: {
      kind: "boolean",
      note: "on a phone, the title and action can wrap side by side",
    },
    line: { kind: "text", note: "what the section is for, under its title; empty: none" },
    level: { kind: "enum", options: LEVELS, note: "3 inside a sheet or a panel" },
    size: {
      kind: "enum",
      options: SIZES,
      note: "panel: a quiet label inside a surface; group: over rows on a page",
    },
  },
  initial: {
    title: "People",
    mark: false,
    count: "3",
    action: "Add access",
    actionWraps: false,
    line: "",
    level: "2",
    size: "page",
  },
  render: ({ title, mark, count, action, actionWraps, line, level, size }) => (
    <div className="w-[28rem]">
      <Section
        help={null}
        action={
          action === "" ? undefined : (
            <Button size="sm" variant="ghost">
              {action}
            </Button>
          )
        }
        actionWraps={actionWraps}
        count={count === "" ? undefined : count}
        level={level === "3" ? 3 : 2}
        line={line === "" ? undefined : line}
        mark={mark ? <StopGlyph label="Stage environment" stop={3} /> : undefined}
        size={size}
        title={title}
      >
        <Card variant="flat">
          {PEOPLE.map((person) => (
            <Row
              key={person.name}
              lead={<PersonAvatar name={person.name} size={32} />}
              line={person.role}
              title={person.name}
            />
          ))}
        </Card>
      </Section>
    </div>
  ),
  jsx: ({ title, mark, count, action, actionWraps, line, level, size }) =>
    jsxElement(
      "Section",
      {
        title,
        mark: mark ? jsxCode('<StopGlyph label="Stage environment" stop={3} />') : undefined,
        count: count === "" ? undefined : count,
        action:
          action === ""
            ? undefined
            : jsxCode(`<Button size="sm" variant="ghost">${action}</Button>`),
        actionWraps: actionWraps ? true : undefined,
        line: line === "" ? undefined : line,
        level: level === "3" ? 3 : undefined,
        size: size === "page" ? undefined : size,
      },
      '<Card variant="flat">\n  <Row … />\n</Card>',
    ),
  usage: {
    do: [
      "Head a group of rows with it: the heading hugs its rows, groups stand twice as far apart.",
      "Put a place's mark in the section heading when the section names the place.",
      "Give it one action at most, a ghost Button at the line's end.",
      "Say what the section is for in its line when its title alone does not.",
      "Explain a word of ours in its title with help, a SectionHelp.",
      "Use level 3 inside a sheet or a panel whose page already has its h2.",
      "Use size panel for a group inside a card, a side panel or the menu: a quiet label.",
      "Use size group for a group of rows standing on a page (a Board lane): its count a badge, its one small action right after it.",
    ],
    dont: [
      "Head a whole page with it: that is the PageHeader.",
      "Put a Card around the heading: the card holds only the rows.",
    ],
  },
});
