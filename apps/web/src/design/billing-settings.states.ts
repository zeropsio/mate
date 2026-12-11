export default {
  title: "Billing settings",
  area: "Settings",
  states: [
    { id: "known", label: "Balance, spending and projects", shows: "known" },
    { id: "lasts-short", label: "A balance that runs out soon", shows: "known" },
    { id: "refill-due", label: "An automatic top-up that has not come", shows: "known" },
    { id: "not-live", label: "A balance that is not live", shows: "known" },
    { id: "spending-unknown", label: "Spending Zerops didn't give", shows: "known" },
    { id: "failed", label: "Balance and spending Zerops didn't give", shows: "failed" },
    { id: "reading", label: "Billing arriving", shows: "reading" },
    { id: "refused", label: "Billing not shared with the viewer", shows: "refused" },
  ],
} as const;
