import { changePressWords, type ApplicationLadder } from "@t3tools/client-runtime/zerops";

import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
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
  const row = (
    <Row
      control={
        canChange ? (
          <DialogTrigger
            render={
              <Button
                aria-label="Change how drafts start"
                className="min-w-28"
                size="sm"
                variant="secondary"
              />
            }
          >
            Change…
          </DialogTrigger>
        ) : undefined
      }
      controlStays
      holdLine
      line={line}
      size="sm"
      title="How drafts start"
    />
  );
  if (!canChange) return row;
  return (
    <Dialog>
      {row}
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>Draft settings</DialogTitle>
        </DialogHeader>
        <DialogPanel>
          <ProjectDraftModes
            controls={app.modes.controls}
            ladder={ladder}
            mergers={app.people ?? null}
            modes={settings.rows}
            nameOf={nameOf}
          />
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}
