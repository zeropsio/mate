export default {
  title: "Mate sign-in in the menu",
  area: "Menu",
  states: [
    { id: "outside-mate", label: "The provider was signed in from a terminal" },
    { id: "first-sign-in", label: "Waiting for the owner's first sign-in" },
    { id: "watcher", label: "Waiting for a colleague's sign-in" },
    { id: "signed-in", label: "A provider login with a signer" },
    { id: "expired", label: "A recorded login needs sign-in again" },
    { id: "unknown", label: "Login evidence has not arrived" },
  ],
} as const;
