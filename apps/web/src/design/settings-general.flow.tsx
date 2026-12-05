import { GeneralSettingsView } from "~/components/settingsNext/automation/GeneralSection";

import { defineFlow } from "./mount";
import { generalFacts } from "./settings-general.fixtures";
import states from "./settings-general.states";

const actions = { onRename: () => {}, onMerging: () => {} };

export default defineFlow(states, {
  view: GeneralSettingsView,
  frame: "page",
  states: {
    editor: { ...actions, groupId: "orchard", facts: generalFacts },
    reader: {
      ...actions,
      groupId: "orchard",
      facts: {
        ...generalFacts,
        rename: "refused",
        deletion: "refused",
        merging: { ...generalFacts.merging, editable: false },
      },
    },
    reading: {
      ...actions,
      groupId: "orchard",
      facts: {
        group: undefined,
        rename: "unknown",
        deletion: "unknown",
        merging: { people: undefined, editable: undefined },
      },
    },
  },
});
