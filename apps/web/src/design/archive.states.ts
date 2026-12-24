export default {
  title: "Archive",
  area: "Settings",
  states: [
    { id: "many", label: "Chats from several Mates, two Mates away" },
    { id: "one", label: "One chat" },
    { id: "nothing", label: "Nothing archived" },
    { id: "reading", label: "A Mate's archive on its way" },
    { id: "more", label: "Chats here, other Mates still read" },
    { id: "unread", label: "A Mate whose archive could not be read" },
    { id: "refused", label: "Bring back refused" },
    { id: "long-names", label: "Long titles and names" },
    { id: "all-away", label: "Every Mate away" },
  ],
} as const;
