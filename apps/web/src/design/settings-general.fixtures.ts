import type { GeneralFacts } from "~/components/settingsNext/automation/automation.logic";

export const generalFacts = {
  group: {
    groupId: "orchard",
    name: "Orchard",
    nameSource: "hq",
    environments: [],
    pending: [],
    production: undefined,
  },
  rename: "allowed",
  deletion: "allowed",
  merging: { people: ["merger-alex"], editable: true },
} satisfies GeneralFacts;
