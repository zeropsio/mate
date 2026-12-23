export default {
  title: "Your pages, the organization's and Zerops",
  area: "Menu",
  states: [
    { id: "owner", label: "An owner, in several organizations" },
    { id: "developer", label: "A developer: no billing, no activity" },
    { id: "one-organization", label: "In one organization" },
    { id: "invited", label: "Invited to another organization" },
    { id: "no-chief", label: "No Chief yet: it is offered" },
    { id: "chief-working", label: "The Chief works" },
    { id: "chief-setting-up", label: "The Chief is being set up" },
    { id: "chief-stopped", label: "The Chief's setup stopped" },
    { id: "credit-low", label: "Credit runs low" },
    { id: "credit-not-live", label: "A balance that is not live" },
    { id: "sign-out-failed", label: "Signing out failed" },
    { id: "long-names", label: "Long names" },
    { id: "menu-closed", label: "The menu closed" },
  ],
} as const;
