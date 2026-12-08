const readingAndSetup = [
  { id: "reading", label: "Places arriving" },
  { id: "withheld", label: "A withheld place" },
  { id: "unfinished", label: "A place whose setup is unfinished" },
  { id: "unavailable", label: "Places could not be read" },
] as const;

export default {
  title: "Settings places",
  area: "Settings",
  states: [
    { id: "wizzard", label: "Production on a Zerops address", shows: "running" },
    { id: "wizzard-vault-reading", label: "An Owner's Vault arriving", shows: "running" },
    { id: "wizzard-vault-failed", label: "Production's Vault could not be read", shows: "running" },
    { id: "harbor-failing", label: "Production down beside two Stages", shows: "failing" },
    { id: "dev-mates", label: "A Mate's Draft, Preview and services in Dev", shows: "running" },
    { id: "fresh", label: "Production is not live yet", shows: "not-deployed" },
    { id: "harbor-dns", label: "A place with a domain waiting for DNS", shows: "failing" },
    { id: "harbor-read-only", label: "A reader of a failing Production", shows: "failing" },
    { id: "harbor-no-billing", label: "A viewer Zerops refuses billing to", shows: "failing" },
    { id: "git-stage", label: "Stage delivered to a Git branch", shows: "other" },
    {
      id: "git-stage-repositories",
      label: "Stage delivered to a Git branch on two repositories",
      shows: "other",
    },
    { id: "outside", label: "Production outside Mate", shows: "outside" },
    ...readingAndSetup.map((state) => ({ ...state, shows: "other" as const })),
    { id: "drafts-unavailable", label: "Draft settings could not be read", shows: "running" },
  ],
} as const;
