export default {
  title: "Confirm",
  area: "Settings",
  states: [
    { id: "destructive", label: "Losing something" },
    { id: "primary", label: "Going ahead" },
    {
      id: "mate-update-anyway",
      label:
        "A Mate's update past its organisation's hold, Mate and Zerops Control Plane, under the release loader",
    },
    { id: "mate-update-zcp", label: "A Zerops Control Plane only update under the release loader" },
  ],
} as const;
