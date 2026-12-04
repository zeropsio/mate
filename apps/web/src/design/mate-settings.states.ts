export default {
  title: "A Mate’s Settings",
  area: "Settings",
  states: [
    { id: "own-mate", label: "Your Mate", shows: "personal" },
    { id: "automated-mate", label: "An automated Mate", shows: "automated" },
    { id: "operation-waiting", label: "An operation waits", shows: "operation" },
    { id: "restart-failed", label: "A restart failed", shows: "restart-failed" },
    { id: "not-connected", label: "Connecting to the Mate", shows: "connecting" },
    { id: "name-and-face", label: "Change the name and face", shows: "identity" },
  ],
} as const;
