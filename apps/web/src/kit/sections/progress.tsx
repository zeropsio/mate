import { Card, CardPanel } from "~/components/ui/card";
import { Progress } from "~/components/ui/progress";

import { defineKitSection } from "../kitSection";
import { SpecimenBlock, Specimens } from "../Specimen";
import { ChosenProgress } from "../states/Chosen";

export default defineKitSection({
  id: "progress",
  title: "Progress",
  purpose:
    "A long operation as one row: its step in words that replace themselves, its clock beside an honest estimate, a bar that only moves forward; on a StatusPage for a whole page.",
  group: "Chosen",
  kind: "Feedback",
  source: "apps/web/src/components/ui/progress.tsx",
  render: () => (
    <Specimens>
      <SpecimenBlock
        note="Its step in words, its clock beside an honest estimate, a bar that only moves forward."
        title="Under way, done and failed"
      >
        <ChosenProgress />
      </SpecimenBlock>
      <SpecimenBlock title="With an illustrated step">
        <div className="@container">
          <Progress
            at={1}
            label="Building Preview"
            nowMs={48_000}
            renderSurface={(meter) => (
              <Card variant="flush">
                {meter}
                <CardPanel>Draft #1 will be available at its Preview address.</CardPanel>
              </Card>
            )}
            steps={["Preparing Preview", "Building Preview", "Opening Preview"]}
          />
        </div>
      </SpecimenBlock>
    </Specimens>
  ),
});
