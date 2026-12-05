export default {
  title: "Settings places",
  area: "Settings",
  states: [
    { id: "ladder", label: "Drafts, main, Stage and Production" },
    { id: "production", label: "Production addresses" },
    { id: "production-dns", label: "Production with DNS records open" },
    { id: "reading", label: "Places arriving" },
    { id: "release-failed", label: "A release that failed" },
    { id: "production-recovering", label: "Production is down with a release in progress" },
    { id: "outside", label: "Production outside Mate" },
    { id: "withheld", label: "A withheld place" },
    { id: "unfinished", label: "A place whose setup is unfinished" },
    { id: "unavailable", label: "Places could not be read" },
  ],
} as const;
