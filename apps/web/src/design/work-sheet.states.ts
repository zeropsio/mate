export default {
  title: "Work sheet",
  area: "Work",
  states: [
    { id: "p4-draft-ready", label: "Ready to accept, beside the conversation" },
    { id: "p4-draft-ready-no-drop", label: "The same Draft, Drop not offered" },
    { id: "p4-draft-at-work", label: "The same Draft, its Mate at work on it: no Accept" },
    {
      id: "making-request",
      label: "No Draft yet, asked in the chat: the request, Work then Open a Draft, its copy",
    },
    {
      id: "making-request-short",
      label: "No Draft yet, a one-line request: the head says it whole, no Request fold",
    },
    {
      id: "making-request-pictures",
      label: "No Draft yet, asked with words and two pictures: the head quotes both",
    },
    {
      id: "making-request-picture",
      label: "No Draft yet, asked with only a picture: the head quotes the picture",
    },
    {
      id: "making-stopped",
      label: "No Draft yet, its Mate stopped: it says so, with Open a Draft",
    },
    { id: "task-change-with-brief", label: "A task's Draft, its Brief under the Description" },
    { id: "p6-backlog-task", label: "A Backlog task with its brief and Take" },
    { id: "p9-backlog-task-sketch", label: "A Backlog task with a longer brief" },
    { id: "p36-taken-on-the-board", label: "A task its Mate works on, opened from the Board" },
    { id: "p37-taken-with-crew", label: "A task its Mate's crew builds, a piece asking" },
    { id: "taken-with-draft", label: "A taken task beside its conversation, ready to accept" },
    {
      id: "merged-with-pull-request",
      label: "A merged task beside its conversation, GitHub mirroring its change",
    },
    { id: "live-with-pull-request", label: "The same task, live in production" },
    { id: "ended-without-change", label: "A task its Mate answered without a change" },
    {
      id: "dropped-with-its-draft",
      label: "A task its person dropped with its Draft: Stopped, Put back in line",
    },
    { id: "p41-piece-review", label: "A crew piece built, waiting for its Accept" },
    { id: "p56-crew-draft-ready", label: "A crew's Draft, ready to accept" },
    { id: "p57-crew-draft-wide", label: "The Draft opened wide, Now beside its files" },
    {
      id: "p58-crew-draft-at-work",
      label: "A crew's Draft its crew's run still works in: who works, its pieces, no Accept",
    },
    {
      id: "p59-crew-draft-after-run",
      label: "The same Draft once its crew's run finished: its Mate's, the crew's part a step",
    },
    { id: "p77-two-drafts-ready", label: "Two Drafts ready at once, walked 1/2" },
    { id: "change-with-pull-request", label: "A merged change GitHub mirrors, no task behind it" },
    { id: "merged-on-the-board", label: "A merged task picked from the Board's Merged lane" },
    { id: "board-lanes", label: "The Board's page, a task in every lane" },
    { id: "board-ready-picked", label: "The Board's page, a task's Draft ready to accept picked" },
    { id: "board-draftless-picked", label: "The Board's page, a task with no Draft yet picked" },
    {
      id: "taken-replied",
      label: "A task its Mate replied to without a change: Mark done waits on the reader",
    },
    {
      id: "board-replied-picked",
      label: "The Board's page, a task its Mate replied to without a change picked",
    },
    {
      id: "board-outside-asks",
      label: "The Board's page, a schedule's question and a webhook's failed task, asked by role",
    },
    { id: "schedule-asks", label: "A schedule's task asks its maker; the reader may answer it" },
    {
      id: "webhook-failed",
      label: "A webhook's task failed on a refused key, which the reader replaces",
    },
    { id: "webhook-retry", label: "A webhook's task failed; the reader may try it again" },
  ],
} as const;
