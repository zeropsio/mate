const wayIn = "The way in";
const open = "A design open";

export default {
  title: "Designs",
  area: "Conversation",
  states: [
    { id: "empty", group: wayIn, label: "No design yet" },
    { id: "styles", group: wayIn, label: "Picking a style" },
    { id: "several", group: wayIn, label: "Three designs" },
    { id: "elsewhere", group: wayIn, label: "One not in the project" },
    { id: "one-open", group: open, label: "Checkout open, the conversation beside it" },
    { id: "chip", group: open, label: "The Hero pointed at: a chip in the composer" },
    { id: "sent", group: open, label: "The message sent with its chip" },
  ],
} as const;
