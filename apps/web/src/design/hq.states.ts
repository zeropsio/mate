export default {
  title: "HQ",
  area: "Settings",
  states: [
    { id: "default", label: "HQ and policy arrive for an owner" },
    { id: "read-only", label: "HQ and policy for a member" },
    { id: "waiting", label: "Waiting for HQ" },
    { id: "no-organization", label: "No organization selected" },
  ],
} as const;
