export default {
  title: "Draft pane",
  area: "Work",
  states: [
    { id: "reading", label: "Reading the Draft's address" },
    { id: "no-site", label: "A Draft with no reported site" },
    { id: "frame", label: "The Draft's site in its frame" },
    { id: "frame-refused", label: "A Draft whose page refuses to be shown inside Mate" },
    { id: "accepted", label: "An accepted Draft, its version to view" },
    { id: "ended", label: "A Draft that has ended" },
    { id: "asleep", label: "A Draft whose dev copy sleeps, woken in place" },
  ],
} as const;
