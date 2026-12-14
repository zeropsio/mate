export default {
  title: "Rows placed by their item",
  area: "Conversation",
  states: [
    { id: "run-at-answer", label: "A crew run started after the Mate's answer, turns after it" },
    { id: "run-at-note", label: "A crew run started at a note the Mate wrote mid-run" },
    { id: "run-older-mate", label: "A crew run whose start named no item: at the end" },
    {
      id: "run-live-unloaded",
      label: "A live crew run started in turns not loaded yet: under the load-earlier line",
    },
    {
      id: "run-landed",
      label: "A crew piece went into Fen's code after later talk: the card under that talk",
    },
  ],
} as const;
