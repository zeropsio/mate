/**
 * The crew's report on a run this conversation's card started, as the crew speaking to the Mate:
 * the crew's faces and "The crew → Opal" on its name line, with Open crew run, the same way into
 * the run as its line (`CrewRunLine`); then its words ("Landed: …"). The report arrives as a
 * message to the Mate (`crewReportOf`), so it is never drawn as the person's, nor addressed to them.
 */
import { use } from "react";

import { openCrewTab } from "~/zerops/crew/crewTab";
import { useCrew } from "~/zerops/crew/useCrew";
import { TimelineRowCtx } from "../chat/timelineContext";
import { InlineButton } from "../ui/button";
import { Text } from "../ui/text";
import { MateFace } from "../zerops/primitives";
import type { CrewRunLineFace } from "./CrewRunLine";

export function CrewReport({
  text,
  mateName,
}: {
  readonly text: string;
  readonly mateName: string;
}) {
  const { threadRef, activeThreadEnvironmentId } = use(TimelineRowCtx);
  const { view } = useCrew(activeThreadEnvironmentId);
  return (
    <CrewReportView
      faces={
        view === null
          ? []
          : view.crewmates.map((row) => ({
              handle: row.crewmate.handle,
              displayName: row.crewmate.displayName,
              tint: row.crewmate.tint,
              working: row.working,
            }))
      }
      mateName={mateName}
      onOpen={threadRef === null ? undefined : () => openCrewTab(threadRef, { setUp: false })}
      text={text}
    />
  );
}

export function CrewReportView({
  text,
  mateName,
  faces,
  onOpen,
}: {
  readonly text: string;
  /** The Mate the crew reports to: its name line says so. */
  readonly mateName: string;
  readonly faces: ReadonlyArray<CrewRunLineFace>;
  /** The Crew tab, at the run; absent where there is none to open. */
  readonly onOpen?: (() => void) | undefined;
}) {
  return (
    <div className="grid min-w-0 gap-1" data-conversation-event="crew-report">
      <Text className="flex min-h-6 min-w-0 items-center gap-2" render={<div />} variant="remark">
        {faces.length === 0 ? null : (
          <span aria-hidden="true" className="flex shrink-0 items-center gap-0.5">
            {faces.map((face) => (
              <MateFace key={face.handle} size={16} state="idle" tint={face.tint} />
            ))}
          </span>
        )}
        <span className="min-w-0 truncate">
          <span className="font-medium text-foreground">The crew</span>
          {` → ${mateName}`}
        </span>
        {onOpen === undefined ? null : (
          <span className="ms-auto shrink-0">
            <InlineButton onClick={onOpen}>Open crew run</InlineButton>
          </span>
        )}
      </Text>
      <p className="min-w-0 text-prose text-pretty text-foreground">{text}</p>
    </div>
  );
}
