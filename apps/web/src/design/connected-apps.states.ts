export default {
  title: "Connected apps",
  area: "Settings",
  states: [
    { id: "reading", label: "Not read yet" },
    { id: "none", label: "None yet: the one press and why" },
    { id: "apps", label: "Three apps, used and not" },
    { id: "unknown-host", label: "An app whose host is no maker's" },
    { id: "off", label: "The organization turned them off" },
  ],
} as const;
