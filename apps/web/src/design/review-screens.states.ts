export default {
  title: "A change's pages in its review",
  area: "Review",
  states: [
    { id: "changed", label: "A page the change changes: as it stood, as it will be" },
    { id: "added", label: "A page the change brings" },
    { id: "removed", label: "A page the change takes away" },
    { id: "phone", label: "A phone's page changed" },
    { id: "reading", label: "Both sides still read" },
    { id: "narrow", label: "A page changed, the review 360 wide" },
  ],
} as const;
