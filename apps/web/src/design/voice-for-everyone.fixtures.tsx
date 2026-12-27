import { DrawnVoice, type DrawnVoiceProps } from "~/components/voice/DrawnVoice";

import { AccountFixture, PANEL } from "./account-panel.fixtures";
import { projectMateFixtures } from "./project-mate.fixtures";
import { MateFlowView } from "./project-mate.flow";
import { ORGANIZATION_PAGES, YOUR_PAGES } from "./settings-bar.fixtures";

export type VoiceForEveryoneProps = DrawnVoiceProps;

const NOVA = {
  ...projectMateFixtures["mosaic-mate-lumi"],
  name: "Nova",
  face: { tint: "sky", shape: "pick" },
} as const;
const NINA = {
  name: PANEL.name,
  picture: null,
  organization: "Northwind",
  organizationPicture: null,
};

export const VoiceForEveryone = (props: VoiceForEveryoneProps) => (
  <DrawnVoice
    {...props}
    around={{
      pages: { organization: ORGANIZATION_PAGES, you: YOUR_PAGES },
      mate: (voice) => <MateFlowView record={NOVA} voice={voice} />,
      panel: (panel) => <AccountFixture panel={panel} person={NINA} />,
    }}
  />
);
