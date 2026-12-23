export default {
  title: "Archive",
  area: "Settings",
  states: [
    { id: "many", label: "Chats from several Mates, two Mates not connected" },
    { id: "one", label: "One chat" },
    { id: "nothing", label: "Nothing archived" },
    { id: "reading", label: "A Mate's archive on its way" },
    { id: "unread", label: "A Mate whose archive could not be read" },
    { id: "refused", label: "Bring back refused" },
    { id: "long-names", label: "Long titles and names" },
    { id: "none-connected", label: "No Mate connected" },
  ],
} as const;
