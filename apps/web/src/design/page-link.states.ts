export default {
  title: "A page's public link",
  area: "Conversation",
  states: [
    { id: "none", label: "No link yet", shows: "none" },
    { id: "making", label: "Making the link", shows: "none" },
    { id: "made", label: "A link", shows: "made" },
    { id: "changed", label: "The page changed since", shows: "made" },
    { id: "updating", label: "Updating the link", shows: "made" },
    { id: "turning-off", label: "Turning the link off", shows: "made" },
    { id: "refused", label: "Making it refused", shows: "none" },
    { id: "lost", label: "Making it: answer lost", shows: "none" },
    { id: "reader-none", label: "A reader, no link", shows: "none" },
    { id: "reader-made", label: "A reader, a link", shows: "made" },
    { id: "reading", label: "Reading the links", shows: "reading" },
    { id: "failed", label: "Links unreadable", shows: "failed" },
  ],
} as const;
