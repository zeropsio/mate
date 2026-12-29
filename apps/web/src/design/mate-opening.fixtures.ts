import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import type { ComponentProps } from "react";

import type { MateLinkStage } from "~/components/zerops/MateLinkStage";
import type { EvidenceFixture } from "./mount";

export type MateOpeningProps = ComponentProps<typeof MateLinkStage>;

const environmentId = EnvironmentId.make("mate-opening-wren");

const fixture = (voice: MateOpeningProps["voice"]): EvidenceFixture<MateOpeningProps> => ({
  kind: "evidence",
  props: {
    environmentId,
    voice,
    projectId: "wren",
    threadRef: { environmentId, threadId: ThreadId.make("design-mate-opening") },
  },
  evidence: {
    viewer: { user: null, activeOrganization: null },
    account: { orgId: "mate-opening-fixture", commits: [] },
    atomSeeds: {
      mates: new Map([
        [
          environmentId,
          {
            name: "Wren",
            projectId: "wren",
            project: undefined,
            tint: "sky",
            shape: "pick",
            projectUrl: "https://app.example.test/project/wren",
            connected: true,
          },
        ],
      ]),
    },
  },
});

export const mateOpeningFixtures = {
  opening: fixture({
    surface: "stage",
    text: null,
    actions: [],
    processes: false,
    opening: true,
  }),
  refused: fixture({
    surface: "stage",
    text: null,
    actions: [],
    processes: false,
    opening: true,
    refusal: "Too many people are opening Mates. Trying again.",
  }),
  reconnecting: fixture({
    surface: "stage",
    text: "Wren cannot be reached. Trying again.",
    actions: [],
    processes: false,
  }),
  "address-unreachable": fixture({
    surface: "stage",
    text: "This browser can't reach Wren.",
    secondary:
      "Wren is running, so check your connection first. If other sites open, check public access for its Zerops Control Plane service in Platform.",
    face: "sleep",
    severity: "attention",
    actions: ["try-now", "open-in-zerops"],
    processes: false,
  }),
};
