import type { DevWorkRead } from "@t3tools/client-runtime/data/devWork";

import { Card } from "~/components/ui/card";
import { List } from "~/components/ui/list";
import { DraftRow, DraftsTogether } from "~/components/zerops/primitives/DraftRow";
import { PreviewRow } from "~/components/zerops/primitives/PreviewRow";

import { defineKitSection } from "../kitSection";
import { Specimen, SpecimenBlock, SpecimenGrid, Specimens } from "../Specimen";

const EMIL = {
  projectId: "emil",
  name: "Emil",
  face: { tint: "rose", shape: "pentagon" },
} as const;
const READY = { word: "Ready to try", tone: "info", moving: false } as const;
const ALONE: DevWorkRead["together"] = { state: undefined, noAddress: false };
const DISCONNECTED: DevWorkRead["together"] = {
  state: { word: "none can merge: GitHub disconnected", tone: "danger", moving: false },
  noAddress: true,
};

const draft = (number: number, title: string, host?: string) => ({
  key: String(number),
  mate: EMIL,
  repo: "web",
  number,
  title,
  state: READY,
  host:
    host === undefined
      ? ({ kind: "none" } as const)
      : ({ kind: "open", host, url: `https://${host}` } as const),
});

export default defineKitSection({
  id: "draft-row",
  title: "Draft row, Preview row",
  purpose:
    "One open Draft or one Preview in any list of a Mate's work: #n and its title wrapping on a phone, where it stands and where to try it; a Preview's part, what it runs and its host. What every Draft of a list shares is said once in the list's head and left out of the rows.",
  group: "Chosen",
  kind: "Data",
  source: "apps/web/src/components/zerops/primitives/DraftRow.tsx",
  render: () => (
    <Specimens>
      <SpecimenBlock title="Rows">
        <SpecimenGrid size="lg">
          <Specimen label="DraftRow face" note="its host, or none on an address">
            <Card size="rows">
              <List>
                <DraftRow
                  draft={draft(
                    11,
                    "Home page for production: no tweak panel",
                    "webpool-4003.zerops.app",
                  )}
                  face
                  groupId="kit"
                  together={ALONE}
                />
                <DraftRow
                  draft={draft(
                    9,
                    "Defensive security page: one block at a time, the bar from the start",
                  )}
                  face
                  groupId="kit"
                  together={ALONE}
                />
              </List>
            </Card>
          </Specimen>
          <Specimen label="DraftsTogether" note="said once; the rows keep only their own">
            <Card size="rows">
              <p className="flex flex-wrap items-baseline gap-x-1.5 px-3 pt-2.5 text-caption text-muted-foreground">
                <span>1 Mate · 2 Drafts open</span>
                <DraftsTogether together={DISCONNECTED} />
              </p>
              <List>
                <DraftRow
                  draft={draft(23, "Store each tea's caffeine level")}
                  groupId="kit"
                  together={DISCONNECTED}
                />
                <DraftRow
                  draft={draft(21, "Show how much is left as a bar under each tea")}
                  groupId="kit"
                  together={DISCONNECTED}
                />
              </List>
            </Card>
          </Specimen>
          <Specimen label="PreviewRow" note="a many-part app names its part">
            <Card size="rows">
              <List>
                <PreviewRow
                  groupId="kit"
                  preview={{
                    key: "deck",
                    mate: EMIL,
                    part: "deck",
                    runs: "version 1",
                    host: "deckstage-328a-3000.zerops.app",
                    url: "https://deckstage-328a-3000.zerops.app",
                  }}
                />
              </List>
            </Card>
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
    </Specimens>
  ),
});
