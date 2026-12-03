import { AccountSettings } from "~/components/settings/AccountSettings";

import states from "./account.states";
import { defineFlow, type EvidenceFixture, type FlowEvidence } from "./mount";
import { settingsViewer } from "./settings.fixtures";

function account(viewer: FlowEvidence["viewer"]): EvidenceFixture<Record<string, never>> {
  return { kind: "evidence", props: {}, evidence: { viewer } };
}

export default defineFlow<(typeof states.states)[number], Record<string, never>>(states, {
  view: AccountSettings,
  frame: "page",
  states: {
    default: account(settingsViewer),
    "no-organization": account({ ...settingsViewer, activeOrganization: null }),
    "signed-out": account({ user: null, activeOrganization: null }),
  },
});
