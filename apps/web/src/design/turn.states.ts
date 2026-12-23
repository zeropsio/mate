const reply = "A reply that drew screens";

export default {
  title: "What a turn drew",
  area: "Conversation",
  states: [
    { id: "reply", group: reply, label: "Three screens under the answer" },
    { id: "reply-beside", group: reply, label: "Beside the open design, the chat 416 wide" },
    {
      id: "drawing",
      group: reply,
      label: "At work: the Bag being written, live in the working card",
    },
  ],
} as const;
