const composer = "Above the message box";
const sent = "On top of a sent message";

export default {
  title: "What a message points at",
  area: "Conversation",
  states: [
    { id: "box-one", group: composer, label: "One element of Home, the chat wide" },
    { id: "box-narrow", group: composer, label: "Three elements of Home, the chat 320 wide" },
    { id: "box-new", group: composer, label: "A new design, nothing drawn yet" },
    { id: "sent-one", group: sent, label: "One element of Home, with a picture attached" },
    { id: "sent-seven", group: sent, label: "Seven things on the Bag, the chat 320 wide" },
    { id: "sent-gone", group: sent, label: "A design that is gone: its name and sign" },
  ],
} as const;
