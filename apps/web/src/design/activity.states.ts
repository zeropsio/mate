export default {
  title: "Activity",
  area: "Settings",
  states: [
    { id: "day", label: "A day of people, Mates, HQ and an operator, many Mates at once as one" },
    { id: "people-acts", label: "What people do with Mates, projects and each other" },
    { id: "reading", label: "Reading the activity" },
    { id: "failed", label: "The activity could not be read" },
    { id: "withheld", label: "Activity for owners and admins only" },
    { id: "empty", label: "Nothing has happened yet" },
    { id: "stale", label: "What HQ said before, as it could not be read again" },
    { id: "older", label: "More to show" },
    { id: "older-reading", label: "Reading older activity" },
    { id: "older-failed", label: "Older activity could not be read" },
    { id: "shared-name", label: "Activity by two people with the same name" },
    { id: "product-names", label: "Mate names and daily Git credential activity" },
    { id: "diagnostic-sessions", label: "An operator's diagnostic sessions on a Mate" },
  ],
} as const;
