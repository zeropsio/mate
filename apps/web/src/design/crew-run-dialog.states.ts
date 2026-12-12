export default {
  title: "Crew run dialog",
  area: "Panels",
  states: [
    { id: "plan", label: "A crew on a plan" },
    { id: "metered", label: "A crew on an API key" },
    { id: "mixed", label: "A crew on both" },
    { id: "resume", label: "Keep going after its time ran out" },
    { id: "own-draft", label: "From a card in its conversation's Draft" },
    { id: "plan-used-up", label: "A crewmate's plan is used up" },
  ],
} as const;
