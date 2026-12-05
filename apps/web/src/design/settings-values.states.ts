export default {
  title: "Settings values",
  area: "Settings",
  states: [
    { id: "editor", label: "Values with edit access", shows: "edit" },
    { id: "reader", label: "Values with read access", shows: "read" },
    { id: "reading", label: "Values still arriving", shows: "read" },
    { id: "partial", label: "Some values have arrived", shows: "read" },
    { id: "refused", label: "Values could not be read", shows: "read" },
    { id: "empty", label: "An empty vault", shows: "edit" },
  ],
} as const;
