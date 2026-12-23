const reply = "A reply that drew screens";
const writes = "At work: ten writes, one row";

export default {
  title: "What a turn drew",
  area: "Conversation",
  states: [
    { id: "reply", group: reply, label: "Its ten writes ended: three screens under the answer" },
    { id: "reply-beside", group: reply, label: "Beside the open design, the chat 416 wide" },
    {
      id: "by-command",
      group: reply,
      label: "On Codex: its subagents wrote the screens by command",
    },
    {
      id: "by-command-working",
      group: reply,
      label: "On Codex at work: waiting for 3 subagents, two screens drawn",
    },
    {
      id: "ending",
      group: reply,
      label: "Ending beside the design, the chat 460 wide: its answer's words arriving at the foot",
    },
    {
      id: "reply-460",
      group: reply,
      label: "A reply of desktop screens beside the design, the chat 460 wide: one press and ⋯",
    },
    {
      id: "reply-desktop",
      group: reply,
      label: "A reply of desktop screens, the chat wide: every press on the design's line",
    },
    { id: "reply-phone", group: reply, label: "A reply of one phone's page, the chat wide" },
    {
      id: "drawing-beside",
      group: reply,
      label: "At work beside the open design: the Bag being written",
    },
    { id: "write-1", group: writes, label: "Write 1 of 10: Home, being written" },
    { id: "write-2", group: writes, label: "Write 2 of 10: the Bag, being written" },
    { id: "write-3", group: writes, label: "Write 3 of 10: Home again, being written" },
    { id: "write-4", group: writes, label: "Write 4 of 10: Home again, being written" },
    { id: "write-5", group: writes, label: "Write 5 of 10: Pay, being written" },
    { id: "write-6", group: writes, label: "Write 6 of 10: Home again, being written" },
    { id: "write-7", group: writes, label: "Write 7 of 10: the Bag again, being written" },
    { id: "write-8", group: writes, label: "Write 8 of 10: Home again, being written" },
    { id: "write-9", group: writes, label: "Write 9 of 10: Home again, being written" },
    { id: "write-10", group: writes, label: "Write 10 of 10: Home again, being written" },
  ],
} as const;
