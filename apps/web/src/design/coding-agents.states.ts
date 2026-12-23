export default {
  title: "Coding agents",
  area: "Settings",
  states: [
    { id: "some-waiting", label: "Two Mates wait for the person's sign-in" },
    { id: "none-waiting", label: "Every Mate signed in, one asleep, one automated" },
    { id: "one", label: "One Mate" },
    { id: "long-names", label: "Long names" },
    { id: "with-device", label: "A computer of the person's own beside a Mate" },
    { id: "finding", label: "The Mates are being found" },
    { id: "empty", label: "No Mates yet" },
  ],
} as const;
