export default {
  title: "Settings sections",
  area: "Settings",
  states: [
    { id: "default", label: "Settings sections for an organization owner" },
    { id: "member", label: "Settings sections for an organization member" },
    { id: "without-organization", label: "Settings sections without an organization" },
  ],
} as const;
