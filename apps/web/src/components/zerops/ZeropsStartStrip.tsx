import {
  mateStartingFrom,
  mateStartQuestion,
  startCandidateStanding,
  type CheckoutLease,
  type MateStartQuestion,
  type MateStartingFrom,
} from "@t3tools/client-runtime/zerops";
import type { OrchestrationThreadShell, ScopedThreadRef } from "@t3tools/contracts";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { repoOfUrl } from "@t3tools/shared/hqChanges";
import type { ReactNode } from "react";

import { Button } from "~/components/ui/button";
import type { useZeropsStartReading } from "~/zerops/useZeropsMateNextStep";
import { useZeropsMateDirectory } from "~/zerops/useZeropsMates";
import { zeropsMateAt } from "~/zerops/mateIdentities";
import { showAskInConversation } from "../ask/askReveal";
import { startAskRows, type StartAskPlace } from "../ask/startAsk.logic";
import { MateFace } from "./primitives";

export function ZeropsStartStrip({
  step,
  choice,
  tint,
  shape,
  onAnswer,
}: {
  readonly step: MateStartQuestion | MateStartingFrom;
  readonly choice?: string | undefined;
  readonly tint: MateTintId;
  readonly shape?: MateShapeId | undefined;
  readonly onAnswer?: (() => void) | undefined;
}) {
  const question = step.kind === "question";
  const title = step.title;
  return (
    <section
      aria-label={title}
      className="grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-x-3 border-rule border-b pt-3 pe-2.5 pb-2.5 ps-4"
      data-composer-top={question ? "start-question" : "starting-from"}
    >
      <MateFace shape={shape} size={24} state={question ? "needs" : "idle"} tint={tint} />
      <div className="min-w-0 text-line leading-4.5">
        <p className={question ? "font-medium text-foreground" : "text-muted-foreground"}>
          {title}
        </p>
        {question && choice !== undefined ? (
          <p className="text-muted-foreground">&quot;{choice}&quot; is accepted but not merged.</p>
        ) : null}
      </div>
      {question && step.button !== undefined && onAnswer !== undefined ? (
        <Button onClick={onAnswer} size="xs" variant="secondary">
          {step.button}
        </Button>
      ) : null}
    </section>
  );
}

/** The checkout start question and the start the composer is waiting on. */
export function useZeropsStartStrip(
  threadRef: ScopedThreadRef | null,
  standing: ReturnType<typeof useZeropsStartReading>,
  start: {
    readonly pendingAsk: OrchestrationThreadShell["pendingAsk"];
    readonly ask: StartAskPlace | undefined;
    readonly mayAnswer: boolean;
    readonly leases: ReadonlyArray<{
      readonly lease: CheckoutLease;
      readonly handed: ReadonlySet<string>;
    }>;
    readonly clock: (iso: string) => string;
  },
): ReactNode {
  const mates = useZeropsMateDirectory();
  const at = threadRef === null ? undefined : zeropsMateAt(mates, threadRef.environmentId);
  const mate = at?.kind === "mate" ? at.mate : undefined;
  const { groupId, hqLive, changes, detail } = standing;
  if (mate !== undefined) {
    const ask = start.ask;
    const question = mateStartQuestion(
      start.pendingAsk,
      start.mayAnswer && ask !== undefined,
      mate.name,
    );
    if (question !== undefined) {
      const choices =
        ask === undefined
          ? undefined
          : startAskRows(
              ask.start,
              hqLive ? changes?.filter(({ repo }) => repo === ask.start.repo) : undefined,
            );
      return (
        <ZeropsStartStrip
          choice={choices?.rows.length === 1 ? choices.rows[0]?.title : undefined}
          onAnswer={
            ask === undefined
              ? undefined
              : () =>
                  showAskInConversation({
                    askId: ask.requestId,
                    holds: (row) =>
                      row.kind === "start-request" &&
                      "id" in row &&
                      row.id === `start-request:${ask.requestId}`,
                  })
          }
          shape={mate.shape}
          step={question}
          tint={mate.tint}
        />
      );
    }
    const starts = start.leases.flatMap(({ lease, handed }) => {
      const origin = lease?.repo === undefined ? null : repoOfUrl(lease.repo);
      if (
        lease.start === undefined ||
        lease.branch === null ||
        origin === null ||
        origin.appId !== groupId ||
        detail === undefined
      ) {
        return [];
      }
      const repo = origin.repo;
      const inRepo = detail.filter((row) => row.repo === repo);
      const hasChange = inRepo.some(
        (row) => row.branch === lease.branch || handed.has(`${repo}#${String(row.number)}`),
      );
      const from = mateStartingFrom(
        lease.start,
        hasChange,
        (pin) => {
          const number = typeof pin === "number" ? pin : pin.number;
          const current = changes?.find((row) => row.repo === repo && row.number === number);
          const found = inRepo.find((row) => row.number === number);
          if (typeof pin === "number") return found ?? current;
          const latest = current?.acceptedVersion ?? found?.acceptedVersion;
          const version =
            latest?.number === pin.version
              ? latest
              : found?.versions?.find((version) => version.number === pin.version);
          return version ?? found ?? current;
        },
        start.clock,
        (number) =>
          startCandidateStanding(inRepo.find((row) => row.number === number)).kind === "accepted",
      );
      return from === undefined
        ? []
        : [<ZeropsStartStrip key={lease.alias} shape={mate.shape} step={from} tint={mate.tint} />];
    });
    if (starts.length > 0) return <>{starts}</>;
  }
  return null;
}
