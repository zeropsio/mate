const open = "A design's tab left open";
const list = "The designs' tab left open";

export default {
  title: "Designs while their Mate is away, from a cold load",
  area: "Conversation",
  states: [
    { id: "stopped", group: open, label: "Juno stopped: Guestbook as the project saved it" },
    { id: "starting", group: open, label: "Juno starting" },
    { id: "updating", group: open, label: "Juno updating" },
    { id: "unreachable", group: open, label: "Juno cannot be reached" },
    { id: "never", group: open, label: "Never reached in this visit: still opening" },
    { id: "unsaved", group: open, label: "A design the project holds no save of" },
    {
      id: "list",
      group: list,
      label: "Juno stopped: the project's designs, one only in the merged code",
    },
  ],
} as const;
