export default {
  title: "Browser notices",
  area: "Settings",
  states: [
    { id: "missing", label: "A sign-out got no answer" },
    { id: "trying", label: "Asking again" },
    { id: "success", label: "Confirmed as yours" },
    { id: "ended", label: "Signed out" },
    { id: "gone", label: "Signed out before confirmation" },
  ],
} as const;
