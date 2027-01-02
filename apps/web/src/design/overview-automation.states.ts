export default {
  title: "Automation on the overview card",
  area: "Projects",
  states: [
    { id: "running", label: "Running, under the project's one Mate" },
    { id: "none", label: "Nothing set: no row" },
    { id: "partly", label: "Its Mates being made" },
    { id: "nokey", label: "No key" },
    { id: "budget", label: "The month's budget reached" },
    { id: "nomates", label: "No Mates yet, three tasks waiting" },
    { id: "asks", label: "A task waits for the reader's answer" },
    { id: "idle", label: "At rest, its last tasks merged" },
    { id: "nowork", label: "No tasks yet" },
    { id: "member", label: "Read by a member" },
    { id: "two", label: "Two Mates and Automation: Mates · 2" },
    { id: "only", label: "A project whose only Mates are automated" },
    { id: "long", label: "A long project name, the budget reached" },
  ],
} as const;
