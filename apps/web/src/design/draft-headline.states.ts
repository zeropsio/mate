export default {
  title: "Draft headline",
  area: "Conversation",
  states: [
    { id: "named-cannot-create", label: "A named project with no right to create another" },
    { id: "named-can-create", label: "A named project with New project offered" },
    { id: "no-project-cannot-create", label: "No project with New project refused" },
  ],
} as const;
