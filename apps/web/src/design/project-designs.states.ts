export default {
  title: "Project page, designs",
  area: "Projects",
  states: [
    { id: "one", label: "Kettle · One design", shows: "overview" },
    { id: "three", label: "Kettle · Three designs", shows: "overview" },
    { id: "five", label: "Kettle · Five designs", shows: "overview" },
    { id: "many", label: "Kettle · 200 designs, the five touched last", shows: "overview" },
    { id: "none", label: "Kettle · No design yet: the way to the first one", shows: "overview" },
    { id: "unread", label: "Kettle · HQ has not read its designs yet", shows: "overview" },
    {
      id: "unread-then",
      label: "Kettle · HQ's first read of its designs ends at 4 s",
      shows: "overview",
    },
    { id: "slow", label: "Kettle · HQ answers after 5 s", shows: "overview" },
    { id: "away", label: "Kettle · HQ never answers", shows: "overview" },
  ],
} as const;
