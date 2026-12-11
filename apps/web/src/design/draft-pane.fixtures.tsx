import { KIT_LINK } from "@t3tools/client-runtime/data/projections/work/__fixtures__/changeSheet";
import { ASLEEP_DRAFT } from "@t3tools/client-runtime/zerops/__fixtures__/draftPane";
import type { ReactNode } from "react";

import type { DraftPaneFace } from "~/components/zerops/DraftPanel.logic";
import { PreviewWake } from "~/components/zerops/mateBrowser/PreviewWake";

import type states from "./draft-pane.states";

/** What a Draft's pane shows: its face, or the wake standing in for its asleep dev copy. */
export interface DraftPaneProps {
  readonly face: DraftPaneFace;
  readonly wake?: ReactNode;
}

export const draftPaneFixtures = {
  reading: { face: { frame: undefined, line: "Reading this draft…", reload: false } },
  "no-site": {
    face: { frame: undefined, line: "This draft has no reported site.", reload: false },
  },
  frame: { face: { frame: "/draft-frame-fixture.html", line: undefined, reload: true } },
  accepted: {
    face: {
      frame: undefined,
      line: "This draft has been accepted.",
      reload: false,
      acceptedVersion: 1,
    },
  },
  ended: { face: { frame: undefined, line: "This draft has ended.", reload: false } },
  asleep: {
    face: { frame: undefined, line: undefined, reload: false },
    wake: <PreviewWake address={ASLEEP_DRAFT} appId={KIT_LINK.appId} />,
  },
} satisfies Record<(typeof states.states)[number]["id"], DraftPaneProps>;
