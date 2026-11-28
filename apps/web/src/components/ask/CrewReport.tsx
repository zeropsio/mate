/**
 * The crew's report on a run this conversation's card started, as the crew speaking to the Mate:
 * the crew's faces and "The crew" on one line, with Open crew run, the same way into the run as its
 * line (`CrewRunLine`); then its words ("Landed: …"). The report arrives as a message to the Mate
 * (`crewReportOf`), so it is never drawn as the person's, nor addressed to them.
 */
import { UsersIcon } from "lucide-react";
import { use } from "react";

import { openCrewTab } from "~/zerops/crew/crewTab";
import { useCrew } from "~/zerops/crew/useCrew";
import { TimelineRowCtx } from "../chat/timelineContext";
import { SpeakerTurn } from "../chat/SpeakerTurn";
import { InlineButton } from "../ui/button";
import { MateFace } from "../zerops/primitives";
import type { CrewRunLineFace } from "./CrewRunLine";

export function CrewReport({ text }: { readonly text: string }) {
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
      onOpen={threadRef === null ? undefined : () => openCrewTab(threadRef, { setUp: false })}
      text={text}
    />
  );
}

export function CrewReportView({
  text,
  faces,
  onOpen,
}: {
  readonly text: string;
  readonly faces: ReadonlyArray<CrewRunLineFace>;
  /** The Crew tab, at the run; absent where there is none to open. */
  readonly onOpen?: (() => void) | undefined;
}) {
  return (
    // The crew speaks as any voice that is not the conversation's Mate does: its mark and name on
    // one line, the way to its run with it, its words under it on the same edge.
    <div data-conversation-event="crew-report">
      <SpeakerTurn
        face={<CrewFaces faces={faces} />}
        meta={
          onOpen === undefined ? null : <InlineButton onClick={onOpen}>Open crew run</InlineButton>
        }
        name="The crew"
      >
        <p className="min-w-0 text-prose text-pretty text-foreground">{text}</p>
      </SpeakerTurn>
    </div>
  );
}

/**
 * A crew's faces as one mark before its name: up to three, each over the edge of the one before.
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
      {/* A crew whose faces are not read yet still has its mark. */}
      {faces.length === 0 ? <UsersIcon className="size-4 text-muted-foreground" /> : null}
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
