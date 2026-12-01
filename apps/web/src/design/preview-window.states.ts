export default {
  title: "Preview window",
  area: "Panels",
  states: [
    { id: "preview", label: "Preview with three targets", shows: "target" },
    { id: "single", label: "Single target", shows: "target" },
    { id: "production", label: "Production selected", shows: "target" },
    { id: "stage", label: "Stage selected", shows: "target" },
    { id: "draft", label: "Draft selected", shows: "target" },
    { id: "all-places", label: "Draft, two Previews, Stage and Production", shows: "target" },
    {
      id: "preview-standing",
      label: "Preview before Accept and after a failed build",
      shows: "target",
    },
    { id: "working-copy", label: "Working copy with an empty Preview", shows: "target" },
    { id: "empty-preview", label: "A link to an empty Preview", shows: "closed-address" },
    { id: "unknown-host", label: "Unknown address", shows: "unknown-host" },
    { id: "reading", label: "Addresses arriving", shows: "reading" },
    { id: "empty", label: "No addresses", shows: "empty" },
    { id: "unavailable", label: "Application unavailable", shows: "unavailable" },
  ],
} as const;
