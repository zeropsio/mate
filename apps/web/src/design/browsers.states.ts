export default {
  title: "Browsers",
  area: "Settings",
  states: [
    { id: "known", label: "A known browser" },
    { id: "waiting", label: "Signing another one out" },
    { id: "unknown", label: "The answer was lost" },
    { id: "new", label: "A browser that isn't confirmed" },
    { id: "window", label: "A window that forgets who the person is" },
    { id: "signed-out", label: "A browser that isn't confirmed signed another one out" },
    { id: "alone", label: "No confirmed browser is left" },
    { id: "unproved", label: "The browser key could not be proved" },
    { id: "only", label: "Only this browser" },
    { id: "empty", label: "No browsers listed" },
    { id: "failed", label: "HQ did not answer" },
    { id: "reading", label: "Reading the list" },
    { id: "long", label: "A long name and an unnamed browser" },
  ],
} as const;
