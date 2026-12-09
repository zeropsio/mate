/**
 * A Mate's release offer, at card size in the release sheet's anatomy: its head is the press that
 * opens the sheet ("Release v0.1.6"), one line says how many changes go out since the live release
 * and what it creates first, and its row is the release's first step. A reader who may release has
 * *Review release* there; one who may not reads whom it waits on. The Mate's reason appears where
 * the card cannot count the changes.
 */
import type { ZeropsProposal } from "@t3tools/client-runtime/zerops/model";
import { REVIEW_RELEASE_LABEL } from "@t3tools/client-runtime/zerops";
import { PROCESS_PRESS_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";

import { AskCard, AskFooter } from "../../ask/AskCard";
import { Button } from "../../ui/button";
import {
  releaseOfferCardTitle,
  releaseOfferSummary,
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
  readonly mateName: string;
  /** How many changes would go out; none while the card knows of none. */
  readonly changes: number;
  /** The services the release creates in production first, as HQ's plan says; none where none. */
  readonly creates: ReadonlyArray<string>;
  /** What production runs now: its release. */
  readonly now: { readonly tag: string } | undefined;
  readonly onReview: () => void;
  readonly onNotNow: () => void;
  readonly refusal?: string | undefined;
}

export function ReleaseOfferAskCard(props: ReleaseOfferAskCardProps) {
  const { proposal, view } = props;
  const { state } = view;
  const summary = releaseOfferSummary({
    changes: props.changes,
    live: props.now?.tag,
    creates: props.creates,
  });
  // The changes are the why: the Mate's reason stands in only where the card knows none of them.
  const reason = proposal.reason?.trim() ?? "";
  const words = view.collapsed
    ? undefined
    : props.changes > 0 && summary !== null
      ? summary
      : reason === ""
        ? undefined
        : reason;
  return (
    <div data-proposal={proposal.id} data-proposal-kind={proposal.kind}>
      <AskCard
        askId={proposal.id}
        onNotNow={props.onNotNow}
        footer={
          // The release's first step: its press for a reader who may release, read by anyone who
          // reads the conversation; else what became of it, or whom it waits on.
          state.kind === "waiting" ? (
            <Button
              data-ask-main=""
              disabled={view.blocked !== undefined}
              onClick={props.onReview}
              size="md"
              variant="primary"
            >
              {REVIEW_RELEASE_LABEL}
            </Button>
          ) : (
            <AskFooter
              action={
                state.kind === "failed" && view.again ? (
                  <Button onClick={props.onReview} variant="secondary">
                    {REVIEW_RELEASE_LABEL}
                  </Button>
                ) : undefined
              }
              state={state}
            />
          )
        }
        note={view.blocked}
        kind={proposal.kind}
        open={{
          name: PROCESS_PRESS_WORDS.openRelease(view.suggestion).label,
          onOpen: props.onReview,
        }}
        state={state.kind}
        title={releaseOfferCardTitle(view.suggestion)}
        where={null}
        why={words === undefined ? null : { who: props.mateName, words }}
      >
        {view.collapsed || view.moved === undefined ? null : (
          <Text render={<p />} variant="note" data-release-moved>
            {view.moved}
          </Text>
        )}
        {refusalOf(props.refusal)}
      </AskCard>
    </div>
  );
}
