export default {
  title: "Closed chats",
  area: "Conversation",
  states: [
    { id: "closed-chats", label: "Closed chats with one active chat", shows: "ready" },
    { id: "reading-closed-chats", label: "Reading closed chats", shows: "loading" },
    { id: "no-closed-chats", label: "No closed chats", shows: "empty" },
    { id: "closed-chats-unavailable", label: "Closed chats unavailable", shows: "unavailable" },
  ],
} as const;
