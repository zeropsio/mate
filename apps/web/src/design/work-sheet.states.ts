export default {
  title: "Work sheet",
  area: "Work",
  states: [
    { id: "p4-draft-ready", label: "A Draft ready to accept, beside the conversation" },
    { id: "p6-backlog-task", label: "A Backlog task with its brief and Take" },
    { id: "p9-backlog-task-sketch", label: "A Backlog task with a longer brief" },
    { id: "p36-taken-on-the-board", label: "A task its Mate works on, opened from the Board" },
    { id: "p37-taken-with-crew", label: "A task its Mate's crew builds, a piece asking" },
    { id: "p41-piece-review", label: "A crew piece built, waiting for its Accept" },
    { id: "p56-crew-draft-ready", label: "A crew's Draft ready to accept" },
    { id: "p57-crew-draft-wide", label: "The Draft opened wide, Now beside its files" },
    { id: "p77-two-drafts-ready", label: "Two Drafts ready at once, walked 1/2" },
  ],
} as const;
