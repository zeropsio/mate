export default {
  title: "Open browsers",
  area: "Menu",
  states: [
    { id: "two", label: "Two browsers open" },
    { id: "opened", label: "Another one has just opened" },
    { id: "many", label: "Twelve open, long names and one without a name" },
    { id: "unproved", label: "This browser could not be told apart" },
  ],
} as const;
