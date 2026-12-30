export default {
  title: "A Mate's first conversation",
  area: "Conversation",
  states: [
    { id: "loading", label: "Waiting for the Mate's name and conversation", shows: "loading" },
    {
      id: "linked",
      label: "Preparing the first conversation",
      shows: "starting-first-conversation",
    },
    { id: "sign-in", label: "Connect a provider from an existing Mate", shows: "needs-sign-in" },
    { id: "signed-in", label: "Signed in, its Mate finishing it", shows: "needs-sign-in" },
    { id: "watcher", label: "The operator needs to sign in", shows: "needs-sign-in" },
    {
      id: "waiting-for-operator",
      label: "Watching a Mate before its first conversation",
      shows: "waiting-for-operator",
    },
    { id: "ready", label: "Handing over the conversation", shows: "ready" },
    { id: "failed", label: "Opening failed and can be retried", shows: "failed" },
    { id: "link", label: "The link is reconnecting", shows: "link" },
  ],
} as const;
