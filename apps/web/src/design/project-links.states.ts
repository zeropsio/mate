export default {
  title: "A project's public links",
  area: "Projects",
  states: [
    { id: "links", label: "Links by a Mate and a person", shows: "known" },
    { id: "empty", label: "No link yet", shows: "known" },
    { id: "extending", label: "Extending a link", shows: "known" },
    { id: "turning-off", label: "Turning a link off", shows: "known" },
    { id: "refused", label: "Turning off refused", shows: "known" },
    { id: "reader", label: "A reader", shows: "known" },
    { id: "stale", label: "Read again failed", shows: "known" },
    { id: "reading", label: "Reading", shows: "reading" },
    { id: "failed", label: "Unreadable", shows: "failed" },
  ],
} as const;
