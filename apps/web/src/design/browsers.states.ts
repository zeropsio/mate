export default {
  title: "Browsers",
  area: "Settings",
  states: [
    { id: "known", label: "A known browser" },
    { id: "waiting", label: "Not me is waiting for HQ" },
    { id: "unknown", label: "The answer was lost" },
    { id: "new", label: "A new browser" },
    { id: "unproved", label: "The browser key could not be proved" },
    { id: "only", label: "Only this browser" },
    { id: "empty", label: "No browsers listed" },
    { id: "failed", label: "HQ did not answer" },
    { id: "reading", label: "Reading the list" },
    { id: "long", label: "A long name and an unnamed browser" },
  ],
} as const;
