import { MateCard, MateGrid } from "~/components/zerops/primitives";

import { defineKitSection } from "../kitSection";
import { Specimen, SpecimenBlock, SpecimenGrid, Specimens } from "../Specimen";

const RUNNING = { word: "Running", tone: "success", cause: undefined, fix: undefined } as const;

export default defineKitSection({
  id: "mate-card",
  title: "Mate card",
  purpose:
    "One Mate in every list on a project's page: its face, name and whose it is, what it works on or in red why it cannot work, its state, its one fix where the reader may press it, its cost where cost is the topic. The whole card opens its page.",
  group: "Chosen",
  kind: "Identity",
  source: "apps/web/src/components/zerops/primitives/MateCard.tsx",
  render: () => (
    <Specimens>
      <SpecimenBlock title="States">
        <SpecimenGrid size="lg">
          <Specimen label="calm" note="work line, cost">
            <MateGrid>
              <MateCard
                automated={false}
                cost={4462}
                face={{ tint: "coral", shape: "pentagon", state: "idle" }}
                name="Bex"
                state={RUNNING}
                whose="Lukáš’s"
                work="#86 Project page: Publishing, Previews, Mates and Access redesign"
              />
            </MateGrid>
          </Specimen>
          <Specimen label="cannot work" note="cause in red, its fix">
            <MateGrid>
              <MateCard
                automated={false}
                face={{ tint: "olive", shape: "clover", state: "idle" }}
                name="Dax"
                state={{
                  word: "Work stopped",
                  tone: "danger",
                  cause: "Dax restarted and lost its work in progress",
                  fix: { verb: "restart", label: "Restart", offered: true, who: undefined },
                }}
                whose="Jan Saidl’s"
                work="No Draft open"
              />
            </MateGrid>
          </Specimen>
          <Specimen label="automated" note="the bot mark, never a person">
            <MateGrid>
              <MateCard
                automated
                face={{ tint: "slate", shape: "gem", state: "idle" }}
                name="Auto"
                state={{ word: "Running", tone: "success", cause: undefined, fix: undefined }}
                whose="Automated"
                work="#1 Add a footer with the year"
              />
            </MateGrid>
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
    </Specimens>
  ),
});
