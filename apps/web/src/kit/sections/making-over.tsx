import { XIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { MakingOver } from "~/components/ui/making-over";

import { defineKitSection } from "../kitSection";
import { Specimen, SpecimenBlock, SpecimenGrid, Specimens } from "../Specimen";
import { specimenLabel } from "../specimenLabel";

/** A box of a page, light whatever the app's theme: what the layer lies over. */
export function MakingStage({
  small = false,
  children,
}: {
  readonly small?: boolean;
  readonly children: ReactNode;
}) {
  return (
    <div
      className={`relative overflow-hidden rounded-card bg-[linear-gradient(135deg,#cfe3d2,#efe6d0)] ${small ? "h-20 w-32" : "h-48 w-full"}`}
    >
      {children}
    </div>
  );
}

const FAILURE = "OpenRouter could not make the video. Nothing was charged.";

export const MakingAction = () => (
  <>
    <Button aria-label="Close" size="sm" variant="ghost">
      <XIcon aria-hidden />
    </Button>
    <Button size="sm" variant="secondary">
      Try again…
    </Button>
  </>
);

function MakingOverSpecimens() {
  return (
    <Specimens>
      <SpecimenBlock
        note="Over a box of a page being made into: the page through a light blur, the words on the app's own ground."
        title="States"
      >
        <SpecimenGrid size="lg">
          <Specimen label={specimenLabel({ state: "making" })}>
            <MakingStage>
              <MakingOver state="making" words="1:12" />
            </MakingStage>
          </Specimen>
          <Specimen label={specimenLabel({ state: "failed" })}>
            <MakingStage>
              <MakingOver action={<MakingAction />} state="failed" words={FAILURE} />
            </MakingStage>
          </Specimen>
          <Specimen label={specimenLabel({ state: "failed", box: "small" })}>
            <MakingStage small>
              <MakingOver action={<MakingAction />} state="failed" words={FAILURE} />
            </MakingStage>
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
    </Specimens>
  );
}

export default defineKitSection({
  id: "making-over",
  title: "Making over",
  purpose: "A box of a page that a picture or a video is being made into, or failed to be.",
  group: "Kit",
  kind: "Overlays",
  source: "apps/web/src/components/ui/making-over.tsx",
  render: () => <MakingOverSpecimens />,
});
