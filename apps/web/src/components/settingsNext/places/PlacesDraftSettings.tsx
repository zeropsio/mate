import { changePressWords, type ApplicationLadder } from "@t3tools/client-runtime/zerops";

import { Button } from "~/components/ui/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "~/components/ui/collapsible";
import { Row } from "~/components/ui/row";
import { Text } from "~/components/ui/text";
import { ProjectDraftModes } from "~/components/zerops/projectMerging/ProjectDraftModes";
import type { AppMergers } from "~/zerops/useAppMergers";

const workStartWords = {
  ask: "Ask before starting the next draft",
  newest: "Build on the newest change",
  main: "Start from main",
};

export function PlacesDraftSettings({
  app,
  ladder,
  nameOf,
  change,
}: {
  readonly app: Pick<AppMergers, "modes" | "people">;
  readonly ladder: ApplicationLadder | undefined;
  readonly nameOf: (id: string) => string | undefined;
  readonly change: boolean;
}) {
  const { rows, controls } = app.modes;
  const mode = rows?.rows.find(({ chosen }) => chosen);
  const start = rows?.newWorkStart;
  const line = [
    mode === undefined ? undefined : changePressWords(mode.mode, ladder).label,
    start === undefined ? undefined : workStartWords[start],
  ]
    .filter(Boolean)
    .join(" · ");
  const row = (
    <Row
      control={
        change ? (
          <CollapsibleTrigger
            render={
              <Button aria-label="Change how your drafts start" size="sm" variant="secondary" />
            }
          >
            Change
          </CollapsibleTrigger>
        ) : undefined
      }
      controlStays
      line={<Text variant="remark">{line || "Reading draft settings"}</Text>}
      lineWraps
      size="sm"
      title={<Text variant="heading">How your drafts start</Text>}
    />
  );
  if (!change || rows === undefined) return row;
  return (
    <Collapsible>
      {row}
      <CollapsiblePanel>
        <div className="px-3 pb-3">
          <ProjectDraftModes
            controls={controls}
            ladder={ladder}
            mergers={app.people ?? null}
            modes={rows}
            nameOf={nameOf}
          />
        </div>
      </CollapsiblePanel>
    </Collapsible>
  );
}
