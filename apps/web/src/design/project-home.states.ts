export default {
  title: "Project page",
  area: "Projects",
  states: [
    { id: "overview-kettle", label: "Kettle · Overview", shows: "overview" },
    {
      id: "overview-board",
      label: "Postcards · its Task Board: five tasks, a Draft and three changes checked",
      shows: "overview",
    },
    {
      id: "names-stage",
      label: "Almanac · Production live, Stage holding the next release",
      shows: "overview",
    },
    {
      id: "names-mate",
      label: "Almanac · no Stage: Production, then Stage's quiet line",
      shows: "overview",
    },
    {
      id: "names-mates",
      label: "Almanac · no Stage, two Mates: no release row and no Mate's copy",
      shows: "overview",
    },
    {
      id: "service-failed",
      label: "Almanac · two Mates, Wren's worker didn't build",
      shows: "overview",
    },
    {
      id: "names-first",
      label: "Almanac · no Production yet: Stage's first release counts the change that waits",
      shows: "overview",
    },
    {
      id: "names-first-many",
      label: "Almanac · no Production yet, fifteen changes wait: a count and faces, no titles",
      shows: "overview",
    },
    { id: "overview-unpriced", label: "Kettle · Tokens HQ has no price for", shows: "overview" },
    {
      id: "overview-unpriced-only",
      label: "Kettle · Only tokens HQ has no price for",
      shows: "overview",
    },
    { id: "overview-harbor", label: "Harbor shop · Production down", shows: "overview" },
    {
      id: "overview-harbor-deleting",
      label: "Harbor shop · Production's runtime being deleted",
      shows: "overview",
    },
    { id: "overview-setup", label: "Kettle · Stage setup failed", shows: "overview" },
    { id: "place-kettle", label: "Kettle · Production", shows: "places" },
    { id: "place-kettle-settings", label: "Kettle · Production's settings", shows: "places" },
    { id: "mate-harbor", shows: "mates", label: "Harbor shop · Finch's page" },
    { id: "mate-harbor-settings", shows: "mates", label: "Harbor shop · Finch's settings" },
    { id: "mate-harbor-tools", shows: "mates", label: "Harbor shop · Finch's agents" },
    { id: "access-kettle", label: "Kettle · Access", shows: "access" },
    { id: "code-kettle", label: "Kettle · its repository weather", shows: "code" },
    { id: "links-kettle", label: "Kettle · Public links", shows: "links" },
    { id: "settings-kettle", label: "Kettle · Project settings", shows: "settings" },
  ],
} as const;
