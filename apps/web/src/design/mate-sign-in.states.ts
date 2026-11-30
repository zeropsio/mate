export default {
  title: "Mate sign-in in the menu",
  area: "Menu",
  states: [
    { id: "unrecorded", label: "A personal provider login without a signer" },
    { id: "first-sign-in", label: "Waiting for the owner's first sign-in" },
    { id: "watcher", label: "Waiting for a colleague's sign-in" },
    { id: "signed-in", label: "A provider login with a signer" },
    { id: "expired", label: "A recorded login needs sign-in again" },
    { id: "unknown", label: "Login evidence has not arrived" },
    { id: "after-switch", label: "After switching away from the Mate's organisation" },
  ],
} as const;
