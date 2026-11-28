/**
 * The crew's report on a run this conversation's card started, as the crew speaking to the Mate:
 * the crew's faces and "The crew → Opal" on its name line, with Open crew run, the same way into
 * the run as its line (`CrewRunLine`); then its words ("Landed: …") in a bubble. The report arrives as a
 * message to the Mate (`crewReportOf`), so it is never drawn as the person's, nor addressed to them.
 */
import { UsersIcon } from "lucide-react";
import { use } from "react";

import { openCrewTab } from "~/zerops/crew/crewTab";
import { useCrew } from "~/zerops/crew/useCrew";
import { TimelineRowCtx } from "../chat/timelineContext";
import { InlineButton } from "../ui/button";
import { MessageBubble } from "../ui/message-bubble";
import { Text } from "../ui/text";
import { MateFace } from "../zerops/primitives";
import type { CrewRunLineFace } from "./CrewRunLine";
import { LEAD_MARK, LEAD_ROW } from "../chat/runTray";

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
    // The crew speaks as every speaker does: its faces in the lead column, its name line, its
    // words under it on the speakers' edge.
    <article className={LEAD_ROW} data-conversation-event="crew-report">
      <CrewFaces faces={faces} />
      <div className="flex min-w-0 items-center gap-2 text-body leading-5">
        <span className="min-w-0 truncate">
          <span className="font-medium text-foreground">The crew</span>
          <span aria-label="to" className="mx-1 text-muted-foreground">
            →
          </span>
          <span className="text-foreground">{mateName}</span>
        </span>
        {/* Its run is the crew's own: the way to it stands with its name, where the eye is. */}
        {onOpen === undefined ? null : (
          <Text className="flex shrink-0 items-center gap-2" render={<span />} variant="remark">
            <span aria-hidden="true">·</span>
            <InlineButton onClick={onOpen}>Open crew run</InlineButton>
          </Text>
        )}
      </div>
      {/* Said to the Mate, not to the person reading: a bubble, as every word between others. */}
      <div className="col-start-2 flex min-w-0 pt-1.5">
        <MessageBubble render={<p />} speaker="other">
          {text}
        </MessageBubble>
      </div>
    </article>
  );
}

/**
 * A crew's faces as one mark in the lead column: up to three, each over the edge of the one before,
 * 28 px wide at most, so the crew's words start on the same edge as every speaker's.
 */
export function CrewFaces({
  faces,
}: {
  readonly faces: ReadonlyArray<{
    readonly handle: string;
    readonly tint: CrewRunLineFace["tint"];
    readonly working?: boolean;
  }>;
}) {
  return (
    <span aria-hidden="true" className="flex h-5 items-center">
      {/* A crew whose faces are not read yet still has its mark in the column. */}
      {faces.length === 0 ? (
        <span className={LEAD_MARK}>
          <UsersIcon className="size-4" />
        </span>
      ) : null}
      {faces.slice(0, 3).map((face, index) => (
        <span
          className={index === 0 ? "relative" : "relative -ms-2.5"}
          key={face.handle}
          style={{ zIndex: 3 - index }}
        >
          <MateFace size={16} state={face.working === true ? "working" : "idle"} tint={face.tint} />
        </span>
      ))}
    </span>
  );
}
