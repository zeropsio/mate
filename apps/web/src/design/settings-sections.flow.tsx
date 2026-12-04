import { GlobalSettingsFrame } from "~/components/settings/GlobalSettingsFrame";

import { defineFlow, type EvidenceFixture } from "./mount";
import states from "./settings-sections.states";
import { settingsViewer } from "./settings.fixtures";

type FrameProps = Parameters<typeof GlobalSettingsFrame>[0];

const owner: EvidenceFixture<FrameProps> = {
  kind: "evidence",
  props: { narrow: true, pathname: "/settings" },
  route: { path: "/settings", entry: "/settings" },
  evidence: { viewer: settingsViewer },
};

export default defineFlow(states, {
  view: GlobalSettingsFrame,
  frame: "page",
  states: {
    default: owner,
    member: {
      ...owner,
      evidence: {
        viewer: {
          ...settingsViewer,
          activeOrganization: { ...settingsViewer.activeOrganization, roleCode: "BASIC_USER" },
        },
      },
    },
    "without-organization": {
      ...owner,
      evidence: { viewer: { ...settingsViewer, activeOrganization: null } },
    },
  },
});
