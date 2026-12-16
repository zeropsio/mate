export default {
  title: "Project page",
  area: "Projects",
  states: [
    { id: "overview-wizzard", label: "Wizzard · Overview", shows: "overview" },
    {
      id: "names-stage",
      label: "Almanac · Production live, Stage holding the next release",
      shows: "overview",
    },
    {
      id: "names-mate",
      label: "Almanac · no Stage: the next release on its Mate's main's preview",
      shows: "overview",
    },
    {
      id: "names-mates",
      label: "Almanac · no Stage, two Mates: a tile group each",
      shows: "overview",
    },
    {
      id: "names-first",
      label: "Almanac · no Production yet: Stage's next release names the change that waits",
      shows: "overview",
    },
    {
      id: "names-first-many",
      label: "Almanac · no Production yet, fifteen changes wait: their chips wrap",
      shows: "overview",
    },
    { id: "overview-unpriced", label: "Wizzard · Tokens HQ has no price for", shows: "overview" },
    { id: "overview-harbor", label: "Harbor shop · Production down", shows: "overview" },
    {
      id: "overview-harbor-deleting",
      label: "Harbor shop · Production's runtime being deleted",
      shows: "overview",
    },
    { id: "overview-setup", label: "Wizzard · Stage setup failed", shows: "overview" },
    { id: "places-wizzard", label: "Wizzard · Places", shows: "places" },
    { id: "mates-wizzard", label: "Wizzard · Mates", shows: "mates" },
    { id: "mate-harbor", shows: "mates", label: "Harbor shop · Finch's settings" },
    { id: "mate-harbor-tools", shows: "mates", label: "Harbor shop · Finch's Tools page" },
    { id: "access-wizzard", label: "Wizzard · Access", shows: "access" },
    { id: "code-wizzard", label: "Wizzard · Code", shows: "code" },
  ],
} as const;
