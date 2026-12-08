import { changePressWords, type ApplicationLadder } from "@t3tools/client-runtime/zerops";

import { Button } from "~/components/ui/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "~/components/ui/collapsible";
import { Failure } from "~/components/ui/failure";
import { Loading } from "~/components/ui/loading";
import { Text } from "~/components/ui/text";
import { ProjectDraftModes } from "~/components/zerops/projectMerging/ProjectDraftModes";
import type { AppMergers } from "~/zerops/useAppMergers";
import { placesDraftRead } from "./places.logic";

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
  const settings = placesDraftRead(app.modes);
  const canChange = change && settings.kind === "known";
  const line =
    settings.kind === "reading" ? (
      <Loading label="Reading draft settings" shape="line" />
    ) : settings.kind === "unavailable" ? (
      <Failure cause="Draft settings are unavailable." size="line" />
    ) : (
      <Text variant="note">{`How drafts start: ${changePressWords(settings.mode, ladder).label}`}</Text>
    );
  // One quiet line at Dev's foot; its choices unfold under it and save on choice (rule B).
  return (
    <Collapsible data-settings-drafts-line="">
      <div className="flex min-w-0 items-center gap-1 px-4 pt-2 pb-1.5">
        {line}
        {canChange ? (
          <CollapsibleTrigger render={<Button size="xs" variant="link" />}>
            Change
          </CollapsibleTrigger>
        ) : null}
      </div>
      {canChange ? (
        <CollapsiblePanel>
          <div className="px-4 pb-4">
            <ProjectDraftModes
              controls={app.modes.controls}
              ladder={ladder}
              mergers={app.people ?? null}
              modes={settings.rows}
              nameOf={nameOf}
            />
          </div>
        </CollapsiblePanel>
      ) : null}
    </Collapsible>
  );
}
