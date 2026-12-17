export default {
  title: "Tools",
  area: "Panels",
  states: [
    { id: "default", label: "Mate settings" },
    { id: "conversation", label: "A conversation's side panel, opened on a tool" },
    { id: "read-only", label: "Mate settings for a reader" },
    { id: "loading", label: "Loading" },
    { id: "error", label: "Read failed" },
    { id: "offline", label: "The Mate stopped answering" },
    { id: "empty", label: "None added" },
    { id: "signed-in", label: "Tool is signed in" },
    { id: "sign-in-each", label: "Each login's sign-in, two still to do" },
    { id: "proposal", label: "Proposed tool" },
    { id: "action-refused", label: "Tool action refused" },
    { id: "sign-in-mate", label: "Sign-in returns to the Mate" },
    { id: "sign-in-paste", label: "Sign-in needs a pasted address" },
  ],
} as const;
