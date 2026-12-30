export default {
  title: "Browser notices",
  area: "Settings",
  states: [
    { id: "question", label: "Compare with a new browser" },
    { id: "waiting", label: "Confirming" },
    { id: "ending", label: "Signing out" },
    { id: "unknown", label: "The answer was lost" },
    { id: "missing", label: "Sign-out unanswered after the browser disappeared" },
    { id: "refused", label: "HQ refused confirmation" },
    { id: "success", label: "Confirmed for one Mate" },
    { id: "ended", label: "Signed out" },
    { id: "gone", label: "Signed out before confirmation" },
    { id: "own", label: "This browser is new" },
    { id: "window", label: "This window forgets the browser" },
  ],
} as const;
