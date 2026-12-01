export default {
  title: "Run this version",
  area: "Project",
  states: [
    { id: "H-confirm", label: "Confirm an accepted version", shows: "confirm" },
    { id: "H-starting", label: "Checking out the accepted tree", shows: "starting" },
    { id: "H-requested", label: "Waiting for the Mate's start report", shows: "starting" },
    { id: "H-reserving", label: "Reserving a dev-pool container", shows: "starting" },
    { id: "H-running", label: "The temporary address is open", shows: "running" },
    { id: "H-failed", label: "A version did not start", shows: "failed" },
    { id: "H-full", label: "Every place is held", shows: "full" },
    { id: "H-full-freed", label: "A Stop freed a place", shows: "full" },
  ],
} as const;
