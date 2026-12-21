export default {
  title: "Crew line",
  area: "Crew",
  states: [
    { id: "one", label: "One works" },
    { id: "several", label: "Several work" },
    { id: "checking", label: "Its own step runs" },
    { id: "update", label: "Waits for the Mate's update" },
    { id: "still", label: "Nobody works" },
    { id: "asks", label: "Needs you" },
    { id: "paused", label: "Paused" },
    { id: "up-next", label: "Up next behind another crew" },
    { id: "long", label: "Long names" },
  ],
} as const;
