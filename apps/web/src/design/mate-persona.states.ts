export default {
  title: "Mate Settings persona",
  area: "Settings",
  states: [
    { id: "default", label: "No persona" },
    { id: "written", label: "Written persona in use with its full text open" },
    { id: "older", label: "An older template in use" },
    { id: "removed", label: "A removed template in use" },
    { id: "org-loading", label: "Templates loading with an organization persona in use" },
    { id: "org-failed", label: "Templates failed to load with an organization persona in use" },
    { id: "org-stale", label: "The templates could not be refreshed" },
    { id: "mate-loading", label: "Mate settings loading" },
    { id: "mate-failed", label: "Mate settings unavailable before the first read" },
    { id: "offline", label: "Mate stopped answering with a text open" },
    { id: "reader", label: "A reader can open the text" },
    { id: "org-admin", label: "An admin can save to the organization" },
    { id: "write-failed", label: "Press a radio or save to see a refused write" },
  ],
} as const;
