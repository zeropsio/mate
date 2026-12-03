export default {
  title: "Composer mode",
  area: "Conversation",
  states: [
    { id: "chat", label: "Chat in an application", shows: "chat" },
    { id: "chat-alone", label: "Chat outside an application", shows: "chat" },
    { id: "task", label: "Write a task", shows: "task" },
    { id: "task-sending", label: "Send while HQ queues the task", shows: "task" },
    { id: "task-refused", label: "HQ refuses the task", shows: "task" },
    { id: "task-unresolved", label: "HQ's answer is lost", shows: "task" },
  ],
} as const;
