export default {
  title: "Usage",
  area: "Settings",
  states: [
    { id: "cost", label: "Cost of every person's Mates" },
    { id: "partial", label: "Some models have no prices" },
    { id: "costs-hidden", label: "Costs hidden: tokens only" },
    { id: "one", label: "One Mate" },
    { id: "mate-scope", label: "Narrowed to one Mate" },
    { id: "long-names", label: "A long name and large figures" },
    { id: "reading", label: "Reading the report" },
    { id: "empty", label: "Nothing recorded yet" },
    { id: "unavailable", label: "The period cannot be read" },
    { id: "old-address", label: "An old project-name address" },
  ],
} as const;
