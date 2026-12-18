import { KIT_LINK } from "@t3tools/client-runtime/data/projections/work/__fixtures__/changeSheet";
import { ASLEEP_DRAFT } from "@t3tools/client-runtime/zerops/__fixtures__/draftPane";
import type { AppAddress } from "@t3tools/client-runtime/data/projections/place";
import type { ReactNode } from "react";

import type { DraftPaneFace } from "~/components/zerops/DraftPanel.logic";
import { PreviewWake } from "~/components/zerops/mateBrowser/PreviewWake";

import type states from "./draft-pane.states";

/** What a Draft's pane shows: its face, or the wake standing in for its asleep dev copy. */
export interface DraftPaneProps {
  readonly face: DraftPaneFace;
  readonly wake?: ReactNode;
  readonly frameRefusal?: string;
}

/** The asleep Draft awake, its page the flow's own fixture page. */
const AWAKE_DRAFT = {
  key: ASLEEP_DRAFT.key,
  host: ASLEEP_DRAFT.host,
  url: "/draft-frame-fixture.html",
  place: "draft",
  kind: "draft",
  state: "live",
  answers: "serves",
  open: true,
  listed: true,
  mate: ASLEEP_DRAFT.mate,
  part: ASLEEP_DRAFT.part,
  change: ASLEEP_DRAFT.change,
  tab: ASLEEP_DRAFT.tab,
  line: ["In progress", "Colours", "#7", "temporary"],
  versionKey: ASLEEP_DRAFT.versionKey,
} as const satisfies AppAddress;

export const draftPaneFixtures = {
  reading: { face: { frame: undefined, line: "Reading this draft…", reload: false } },
  "no-site": {
    face: { frame: undefined, line: "This draft has no reported site.", reload: false },
  },
  frame: { face: { frame: AWAKE_DRAFT, line: undefined, reload: true } },
  // A Draft whose page sends X-Frame-Options SAMEORIGIN, as Django does by default.
  "frame-refused": {
    face: { frame: AWAKE_DRAFT, line: undefined, reload: true },
    frameRefusal: "X-Frame-Options: SAMEORIGIN",
  },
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
