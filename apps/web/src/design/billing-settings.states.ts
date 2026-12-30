export default {
  title: "Billing settings",
  area: "Settings",
  states: [
    { id: "known", label: "Balance, spending and projects", shows: "known" },
    { id: "lasts-short", label: "A balance that runs out soon", shows: "known" },
    { id: "below-zero", label: "Topped-up credit below zero, promo left", shows: "known" },
    { id: "refill-due", label: "An automatic top-up that has not come", shows: "known" },
    { id: "not-live", label: "A balance that is not live", shows: "known" },
    { id: "spending-unknown", label: "Spending Zerops didn't give", shows: "known" },
    { id: "failed", label: "Balance and spending Zerops didn't give", shows: "failed" },
    { id: "reading", label: "Billing arriving", shows: "reading" },
    { id: "refused", label: "Billing not shared with the viewer", shows: "refused" },
    { id: "unverified", label: "The free tier, offered its first top-up", shows: "known" },
    { id: "auto-top-up", label: "An automatic top-up keeps it going", shows: "known" },
    { id: "no-top-up", label: "A viewer who doesn't top up", shows: "known" },
    {
      id: "many-projects",
      label: "More projects than the page lists, a long name",
      shows: "known",
    },
    { id: "nothing-spent", label: "Nothing has cost anything this month", shows: "known" },
  ],
} as const;
