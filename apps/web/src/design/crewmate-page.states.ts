export default {
  title: "A crewmate's page",
  area: "Panels",
  states: [
    { id: "page", label: "A builder who has worked here" },
    { id: "new", label: "A new crewmate, before Add" },
    { id: "long-job", label: "A long job" },
    { id: "no-conversation", label: "Not worked here yet" },
    { id: "lead", label: "The lead: Runs on limited" },
    { id: "places", label: "Pinned in a project with several places" },
    { id: "refused", label: "Its agent refused its piece, on a long model name" },
  ],
} as const;
