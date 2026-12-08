import { changePressWords, type ApplicationLadder } from "@t3tools/client-runtime/zerops";

import { ChevronDownIcon } from "lucide-react";

import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "~/components/ui/collapsible";
import { Failure } from "~/components/ui/failure";
import { Loading } from "~/components/ui/loading";
import { Row } from "~/components/ui/row";
import { Text } from "~/components/ui/text";
import { ProjectDraftModes } from "~/components/zerops/projectMerging/ProjectDraftModes";
import type { AppMergers } from "~/zerops/useAppMergers";
import { placesDraftRead } from "./places.logic";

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
  const settings = placesDraftRead(app.modes);
  const canChange = change && settings.kind === "known";
  const line =
    settings.kind === "reading" ? (
      <Loading label="Reading draft settings" shape="line" />
    ) : settings.kind === "unavailable" ? (
      <Failure cause="Draft settings are unavailable." size="line" />
    ) : (
      <Text variant="remark">
        {changePressWords(settings.mode, ladder).label}
        {settings.rows.newWorkStart === undefined
          ? null
          : ` · ${workStartWords[settings.rows.newWorkStart]}`}
      </Text>
    );
  if (!canChange) return <Row holdLine line={line} size="sm" title="How drafts start" />;
  // A closed set of choices: it unfolds under its row and saves on choice (rule C).
  return (
    <Collapsible>
      <Row
        holdLine
        line={line}
        meta={
          <ChevronDownIcon
            aria-hidden="true"
            className="size-4 text-muted-foreground group-aria-expanded:rotate-180"
          />
        }
        pressable
        render={<CollapsibleTrigger className="group" />}
        size="sm"
        title="How drafts start"
      />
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
    </Collapsible>
  );
}
