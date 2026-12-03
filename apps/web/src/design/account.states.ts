export default {
  title: "Account",
  area: "Settings",
  states: [
    { id: "default", label: "Account in an organization" },
    { id: "no-organization", label: "Account without an organization" },
    { id: "signed-out", label: "Signed out" },
  ],
} as const;
