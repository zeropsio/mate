import { changePressWords, type ApplicationLadder } from "@t3tools/client-runtime/zerops";

import { Button } from "~/components/ui/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "~/components/ui/collapsible";
import { Row } from "~/components/ui/row";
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
  show,
}: {
  readonly app: AppMergers;
  readonly ladder: ApplicationLadder | undefined;
  readonly nameOf: (id: string) => string | undefined;
  readonly show: "drafts" | "automatic";
}) {
  const { rows, controls } = app.modes;
  if (rows === undefined) return null;
  const mode = rows.rows.find(({ chosen }) => chosen);
  const automatic = rows.switch;
  const setBy = automatic?.setBy === undefined ? undefined : nameOf(automatic.setBy);
  const showDrafts = show === "drafts";
  const title = showDrafts ? "Your drafts" : "Automatic steps";
  const line = showDrafts
    ? [
        mode === undefined ? undefined : changePressWords(mode.mode, ladder).label,
        rows.newWorkStart === undefined ? undefined : workStartWords[rows.newWorkStart],
      ]
        .filter(Boolean)
        .join(" · ")
    : automatic?.value === "allowed"
      ? setBy === undefined
        ? "Allowed"
        : `Allowed · set by ${setBy}`
      : "Off · everyone accepts and merges by hand";
  const editable = showDrafts
    ? rows.newWorkStart !== undefined || rows.rows.some(({ offered, chosen }) => offered && !chosen)
    : automatic?.offered === true;
  if (!showDrafts && automatic === undefined) return null;
  if (!editable) return <Row line={line} lineWraps size="sm" title={title} />;
  return (
    <Collapsible>
      <Row
        control={
          <CollapsibleTrigger
            render={
              <Button aria-label={`Change ${title.toLowerCase()}`} size="sm" variant="secondary" />
            }
          >
            Change
          </CollapsibleTrigger>
        }
        line={line}
        lineWraps
        size="sm"
        title={title}
      />
      <CollapsiblePanel>
        <div className="px-3 pb-3">
          <ProjectDraftModes
            controls={controls}
            ladder={ladder}
            mergers={app.people ?? null}
            modes={rows}
            nameOf={nameOf}
            show={show}
          />
        </div>
      </CollapsiblePanel>
    </Collapsible>
  );
}
