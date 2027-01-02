/**
 * A Mate's release ask, one card from the ask to live, in the release sheet's grammar at card
 * size: its head is the press that opens the sheet ("Release v0.1.6"); one quiet line says who
 * asked and counts what it carries, a press to the same sheet; under it the release's one step,
 * the step under way or waiting as the sheet's own line draws it (`ProcessLine`, folded): whoever
 * may release, HQ's step of it in production with how far it is, the step it failed at and why, or
 * live with where production answers. A reader who may release has *Review release* in its place;
 * put off or replaced, what became of it.
 */
import type { ZeropsProposal } from "@t3tools/client-runtime/zerops/model";
import { REVIEW_RELEASE_LABEL } from "@t3tools/client-runtime/zerops";
import { PROCESS_PRESS_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import type {
  ProcessMate,
  ProcessReader,
  ReleaseProcess,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import { ArrowUpRightIcon, ChevronRightIcon } from "lucide-react";
import { use, useId, type ReactElement, type ReactNode } from "react";

import { FIRST_PRESS } from "@t3tools/client-runtime/zerops/work/mergedGate";
import { AskCard, AskFooter } from "../../ask/AskCard";
import { ConversationWatchContext } from "../../chat/conversationWatch";
import { Button, InlineButton } from "../../ui/button";
import { Meter } from "../../ui/meter";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { MateFace } from "../primitives";
import { ProcessLine } from "../process/ProcessLine";
import {
  RELEASE_OFFER_WORDS,
  releaseOfferCardTitle,
  type ReleaseOfferView,
} from "./productionAsk.logic";
import { Text } from "~/components/ui/text";

/** Why the person's last decision was not kept. A plain element or nothing: no body, no gap. */
const refusalOf = (words: string | undefined) =>
  words === undefined ? null : (
    <Text render={<p />} variant="error" role="alert">
      {words}
    </Text>
  );

interface ReleaseOfferAskCardProps {
  readonly proposal: Extract<ZeropsProposal, { kind: "release.offer" }>;
  readonly view: ReleaseOfferView;
  /** The Mate that asked, by its face. */
  readonly mate: Pick<ProcessMate, "name" | "tint" | "shape">;
  /** How many changes it carries; none while the card knows of none. */
  readonly changes: number;
  /** Its one step (`releaseOfferProcess`); none where the card says words, or offers its press. */
  readonly process: ReleaseProcess | undefined;
  readonly reader: ProcessReader;
  /** How far it is on its way, as HQ's steps stand (`releaseMeter`). */
  readonly meter: { readonly done: number; readonly total: number } | null;
  /** Where production answers, to open once it is live. */
  readonly site: { readonly host: string; readonly url: string } | undefined;
  /** Live with no domain of the person's own: the link to where they put it on one. */
  readonly ownDomain?: ReactElement | undefined;
  readonly onReview: () => void;
  readonly onNotNow: () => void;
  readonly refusal?: string | undefined;
}

/** A press with what happens on click said under it, never over the card's title. */
function Tipped({ tip, children }: { readonly tip: string; readonly children: ReactNode }) {
  const tipId = useId();
  return (
    <Tooltip>
      <TooltipTrigger render={<span aria-describedby={tipId} className="inline-flex" />}>
        {children}
      </TooltipTrigger>
      <span hidden id={tipId}>
        {tip}
      </span>
      <TooltipPopup align="start" side="bottom">
        {tip}
      </TooltipPopup>
    </Tooltip>
  );
}

export function ReleaseOfferAskCard(props: ReleaseOfferAskCardProps) {
  const { proposal, view, process, meter, site } = props;
  const { state } = view;
  const watching = use(ConversationWatchContext);
  // Its press is the reader's own; in someone else's conversation its step names who may release.
  const presses = state.kind === "waiting" && !watching;
  const review = (variant: "primary" | "secondary") => (
    <Tipped tip={RELEASE_OFFER_WORDS.reviewTip}>
      <Button
        data-ask-main=""
        disabled={view.blocked !== undefined}
        onClick={props.onReview}
        size="md"
        variant={variant}
      >
        {view.first ? FIRST_PRESS : REVIEW_RELEASE_LABEL}
      </Button>
    </Tipped>
  );
  return (
    <div data-proposal={proposal.id} data-proposal-kind={proposal.kind}>
      <AskCard
        askId={proposal.id}
        onNotNow={presses ? props.onNotNow : undefined}
        footer={
          presses ? (
            <>
              {review("primary")}
              {view.blocked === undefined ? null : (
                <Text render={<span />} variant="remark">
                  {view.blocked}
                </Text>
              )}
            </>
          ) : state.kind === "failed" && view.again && !watching ? (
            review("secondary")
          ) : state.kind === "notNow" || state.kind === "replaced" ? (
            <AskFooter state={state} />
          ) : state.kind === "done" && state.words !== undefined ? (
            <AskFooter state={{ kind: "done", words: state.words, told: null }} />
          ) : null
        }
        kind={proposal.kind}
        line={
          view.collapsed ? undefined : (
            <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5">
              <span className="flex min-w-0 items-center gap-2">
                <MateFace shape={props.mate.shape} size={16} state="idle" tint={props.mate.tint} />
                <span className="min-w-0 truncate">
                  {RELEASE_OFFER_WORDS.asked(props.mate.name)}
                </span>
              </span>
              {props.changes === 0 ? null : (
                <Tipped tip={RELEASE_OFFER_WORDS.carriesTip}>
                  <InlineButton onClick={props.onReview} tone="muted">
                    {RELEASE_OFFER_WORDS.carries(props.changes)}
                    <ChevronRightIcon aria-hidden="true" />
                  </InlineButton>
                </Tipped>
              )}
            </span>
          )
        }
        open={{
          name: PROCESS_PRESS_WORDS.openRelease(view.suggestion).label,
          onOpen: props.onReview,
        }}
        state={state.kind}
        title={releaseOfferCardTitle(view.suggestion)}
        where={null}
      >
        {process !== undefined ? (
          // Its one step, as tall as the press it stands in place of: the card keeps its height.
          <div className="grid min-h-8 min-w-0 items-center" data-release-step={process.at}>
            <ProcessLine
              beside={
                state.kind === "failed" && state.stillRuns !== undefined ? (
                  <Text className="whitespace-nowrap" render={<span />} variant="remark">
                    <Text variant="code">{state.stillRuns}</Text> {RELEASE_OFFER_WORDS.stillRuns}
                  </Text>
                ) : state.kind === "working" && meter !== null ? (
                  <span className="flex shrink-0 items-center gap-2">
                    <span className="w-16">
                      <Meter tone="primary" value={meter.done / meter.total} />
                    </span>
                    <Text className="tabular-nums" render={<span />} variant="remark">
                      {`${String(meter.done)}/${String(meter.total)}`}
                    </Text>
                  </span>
                ) : state.kind === "done" && site !== undefined ? (
                  <span className="flex items-center gap-2">
                    <Button
                      aria-label={`Open ${site.host}`}
                      render={<a href={site.url} rel="noreferrer" target="_blank" />}
                      size="icon-xs"
                      variant="ghost-muted"
                    >
                      <ArrowUpRightIcon aria-hidden="true" />
                    </Button>
                    {props.ownDomain === undefined ? null : (
                      <InlineButton render={props.ownDomain}>
                        {RELEASE_OFFER_WORDS.ownDomain}
                      </InlineButton>
                    )}
                  </span>
                ) : undefined
              }
              folded
              process={process}
              reader={props.reader}
              yours={null}
            />
          </div>
        ) : state.kind === "reading" ? (
          // Not read yet: its step's place stands, so what it reads moves nothing under it.
          <div aria-hidden="true" className="min-h-8" />
        ) : null}
        {refusalOf(props.refusal)}
      </AskCard>
    </div>
  );
}
