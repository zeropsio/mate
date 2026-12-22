export default {
  title: "Zerops HQ doesn't answer",
  area: "Signing in",
  states: [
    { id: "waiting", label: "Waiting for the next ask" },
    { id: "asking", label: "An ask is out" },
  ],
} as const;
