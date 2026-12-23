export default {
  title: "The settings bar",
  area: "Settings",
  states: [
    { id: "organization", label: "An owner on Team", shows: "organization" },
    { id: "view-only", label: "A developer reading Team", shows: "organization" },
    { id: "you", label: "Your own pages", shows: "you" },
    { id: "alone", label: "A person in no organization: their own pages alone", shows: "you" },
    { id: "long-name", label: "An organization with a long name", shows: "organization" },
  ],
} as const;
