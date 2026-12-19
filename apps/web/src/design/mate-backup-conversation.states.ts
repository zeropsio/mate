export default {
  title: "Mate backup in the conversation",
  area: "Conversation",
  states: [
    {
      id: "B-waiting-unreachable",
      label: "A lost disk: the backup storage does not answer, the Mate takes no message",
    },
    {
      id: "B-waiting-newer",
      label: "A lost disk: the backup is from a newer Mate version, the Mate takes no message",
    },
    {
      id: "B-restored",
      label: "Came back on its backup: the run at the copy ended, one notice says what is gone",
    },
  ],
} as const;
