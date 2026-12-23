const mates = "Mates drawing";

export default {
  title: "Everyone on the canvas",
  area: "Panels",
  states: [
    {
      id: "walk",
      group: mates,
      label: "Juno writes Home with shell commands: words, a section, colours",
    },
    {
      id: "several",
      group: mates,
      label: "Juno, its subagent drawing Cart · V2 and Ana on Product, at once",
    },
    {
      id: "live",
      group: mates,
      label: "Juno and two subagents draw three versions a section at a time, as a real run saves",
    },
    {
      id: "start",
      group: mates,
      label: "A new design from words: empty, its theme, three first pages at once, then they grow",
    },
    {
      id: "asked",
      group: mates,
      label: "Asked about Home: Juno's hand comes with its first word and says what it does",
    },
    {
      id: "visit",
      group: "A colleague's design",
      label: "Ana's design, looked at while Juno draws it: Edit in Mira",
    },
    {
      id: "view-only",
      group: "A colleague's design",
      label: "A colleague's design for one with no Mate of their own there: View only",
    },
  ],
} as const;
