export default {
  title: "Tools",
  area: "Panels",
  states: [
    { id: "default", label: "Mate settings" },
    { id: "conversation", label: "Opened on a tool from a conversation" },
    { id: "chief", label: "Chief’s Tools page" },
    { id: "read-only", label: "Mate settings for a reader" },
    { id: "loading", label: "Loading" },
    { id: "error", label: "Read failed" },
    { id: "offline", label: "The Mate stopped answering" },
    { id: "empty", label: "None added" },
    { id: "signed-in", label: "Tool is signed in" },
    { id: "proposal", label: "Proposed tool" },
    { id: "action-refused", label: "Tool action refused" },
    { id: "sign-in-mate", label: "Sign-in returns to the Mate" },
    { id: "sign-in-paste", label: "Sign-in needs a pasted address" },
  ],
} as const;
