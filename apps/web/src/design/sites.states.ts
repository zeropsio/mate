export default {
  id: "sites",
  title: "Sites",
  area: "Project",
  states: [
    { id: "releasing", label: "A release on its way" },
    { id: "production-down", label: "Production down, a fix to ask for" },
    { id: "release-failed", label: "A release that failed" },
    { id: "dev-ports", label: "A dev on three ports" },
    { id: "stage-coming", label: "A stage coming up" },
    { id: "many-addresses", label: "A big project: a filter over its addresses" },
    { id: "nothing-deployed", label: "Nothing deployed yet" },
    { id: "no-address", label: "No address anywhere yet" },
    { id: "version", label: "Your app version" },
    { id: "all-sites-with-drafts", label: "All sites with three open Drafts" },
  ],
} as const;
