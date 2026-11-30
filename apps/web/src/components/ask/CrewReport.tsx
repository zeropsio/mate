/**
 * The crew reports to the Mate that started its run. The receipt says how the piece ended and
 * names the work still in a copy. Reports recorded as text use their original words.
 */
import type { CrewRunEndReceipt } from "@t3tools/contracts";
import { UsersIcon } from "lucide-react";
import { use } from "react";

import { openCrewTab } from "~/zerops/crew/crewTab";
import { useCrew } from "~/zerops/crew/useCrew";
import { usePanelDraws } from "../chat/conversationWatch";
import { SpeakerTurn } from "../chat/SpeakerTurn";
import { TimelineRowCtx } from "../chat/timelineContext";
import { InlineButton } from "../ui/button";
import { Text } from "../ui/text";
import { MateFace } from "../zerops/primitives";
import type { CrewRunLineFace } from "./CrewRunLine";

type CrewReportBody =
  | { readonly text: string; readonly receipt?: never }
  | { readonly receipt: CrewRunEndReceipt; readonly text?: never };

export function CrewReport(body: CrewReportBody) {
  const { threadRef, activeThreadEnvironmentId, speaker } = use(TimelineRowCtx);
  const { view } = useCrew(activeThreadEnvironmentId);
  const opensCrew = usePanelDraws({ kind: "crew" });
  return (
    <CrewReportView
      {...body}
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
      mateName={speaker.name}
      onOpen={
        threadRef === null || !opensCrew
          ? undefined
          : () => openCrewTab(threadRef, { setUp: false })
      }
    />
  );
}

export function CrewReportView({
  mateName,
  faces,
  onOpen,
  ...body
}: CrewReportBody & {
  readonly mateName: string;
  readonly faces: ReadonlyArray<CrewRunLineFace>;
  /** The Crew tab, at the run; absent where there is none to open. */
  readonly onOpen?: (() => void) | undefined;
}) {
  return (
    <div data-conversation-event="crew-report">
      <SpeakerTurn
        face={<CrewFaces faces={faces} />}
        meta={
          onOpen === undefined ? null : <InlineButton onClick={onOpen}>Open crew run</InlineButton>
        }
        name="The crew"
      >
        {body.receipt === undefined ? (
          <p className="min-w-0 text-prose text-pretty text-foreground">{body.text}</p>
        ) : (
          <CrewReportEnd mateName={mateName} receipt={body.receipt} />
        )}
      </SpeakerTurn>
    </div>
  );
}

function CrewReportEnd({
  mateName,
  receipt: { end, landed },
}: {
  readonly mateName: string;
  readonly receipt: CrewRunEndReceipt;
}) {
  const holding = end.kind === "draft" || end.kind === "not-finished" ? end.holding : [];
  const last =
    end.kind === "draft"
      ? `Added to ${mateName}’s code`
      : end.kind === "no-draft"
        ? "Finished with no changes to add"
        : end.kind === "not-finished"
          ? "The crew did not finish the piece"
          : "The crew’s run ended";
  return (
    <div className="min-w-0 space-y-1.5">
      {landed.length > 0 ? (
        <Text render={<p />} variant="description">
          {landed.join(" · ")}
        </Text>
      ) : null}
      {holding.length > 0 ? (
        <Text render={<p />} variant="remark">
          {holding
            .map(({ task, copy }) =>
              copy === null
                ? `${task} remains open`
                : `${copy}’s own copy of ${mateName}’s code still holds ${task}`,
            )
            .join(". ")}
        </Text>
      ) : null}
      <p className="flex min-w-0 flex-wrap items-baseline gap-x-2">
        <Text variant="heading">{last}</Text>
        {end.kind === "draft"
          ? end.drafts.map(({ host, branch }) => (
              <Text
                key={host}
                render={<code />}
                variant="code"
                chip
                className="break-all text-muted-foreground"
              >
                {end.drafts.length === 1 ? branch : `${host} · ${branch}`}
              </Text>
            ))
          : null}
      </p>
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
