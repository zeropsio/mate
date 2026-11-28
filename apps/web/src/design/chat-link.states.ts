export default {
  id: "chat-link",
  title: "Chat link",
  area: "Settings",
  states: [
    { id: "no-code", label: "No code", shows: "waiting" },
    { id: "waiting", label: "Linking", shows: "waiting" },
    { id: "linked", label: "Linked", shows: "linked" },
    { id: "uncertain", label: "Answer lost", shows: "uncertain" },
    { id: "refused", label: "Refused", shows: "refused" },
    { id: "refused-no-code", label: "Refused without code", shows: "refused" },
  ],
} as const;
