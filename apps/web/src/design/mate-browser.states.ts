export default {
  title: "Browser",
  area: "Panels",
  states: [
    { id: "draft", label: "A Draft beside its conversation", shows: "target" },
    { id: "stage", label: "Switched to Stage in place", shows: "target" },
    {
      id: "production",
      label: "A link to Production, which opens only in its own tab",
      shows: "own-tab",
    },
    {
      id: "several-addresses",
      label: "A Stage and a Draft answering at two addresses each",
      shows: "target",
    },
    { id: "over-app", label: "Full screen over the app", shows: "target" },
    { id: "dev-site", label: "The Mate's own dev site, no Draft on it", shows: "target" },
    { id: "empty-preview", label: "A link to an empty Preview", shows: "closed-address" },
    { id: "asleep-preview", label: "An asleep Preview, opened to wake", shows: "asleep" },
    { id: "waking-preview", label: "A Preview waking, counting how long", shows: "asleep" },
    { id: "refused-preview", label: "A Preview whose wake HQ refused", shows: "asleep" },
    {
      id: "frame-refused",
      label: "A Preview whose page refuses to be shown inside Mate",
      shows: "target",
    },
    {
      id: "preview-merged",
      label: "A Draft's Preview it showed, followed to its Mate's main preview once merged",
      shows: "target",
    },
    {
      id: "draft-checking",
      label: "A Draft it showed, accepted since and being checked",
      shows: "draft-away",
    },
    {
      id: "draft-followed",
      label: "A Draft it showed, followed to its Preview once checked",
      shows: "target",
    },
    { id: "reading", label: "Addresses arriving", shows: "reading" },
    { id: "pick", label: "Addresses answer, none stands first", shows: "pick" },
    { id: "empty", label: "No addresses", shows: "empty" },
    { id: "unavailable", label: "Application unavailable", shows: "unavailable" },
  ],
} as const;
