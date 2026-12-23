/**
 * A reveal on the ask card: a hidden value the Mate cannot see — "Show DATABASE_PASSWORD from
 * production" — with the Mate's why, and the press that shows it on this screen only ("Reveal
 * production value" in production's colour, plain "Reveal" elsewhere) beside Not now. Revealed,
 * the value stands in the card with Copy until it hides, after half a minute or as the person
 * leaves; afterwards the card says to whom it was revealed and when, from HQ's record. Someone
 * without access sees who has it. Props only: the container reveals and records.
 */
import type { ZeropsProposal } from "@t3tools/client-runtime/zerops/model";
import type { ReactNode } from "react";

import { AskCard, AskFooter } from "../../ask/AskCard";
import type { AskState } from "../../ask/ask.logic";
import { AskRevealed } from "../../ask/AskSecret";
import { Button, InlineButton } from "../../ui/button";
import { blockedNote } from "./BlockedNote";
import { proposalAskWhere } from "./proposal.logic";
import { revealPress } from "./reveal.logic";
import { Text } from "~/components/ui/text";

interface RevealAskCardProps {
  readonly proposal: Extract<ZeropsProposal, { kind: "env.reveal" }>;
  readonly state: AskState;
  /** Stage or Production, where the value's project is one of its application's environments. */
  readonly tier: "stage" | "production" | null;
  /** The conversation's own project: a value there is this Mate's. */
  readonly homeProjectId: string | null;
  /** Who asked: the why reads as its words. */
  readonly mateName: string;
  /** The value, while it is shown on this screen; `null` otherwise. */
  readonly value: string | null;
  /** Why the press cannot be pressed yet ("Reaching your organization's HQ…"). */
  readonly blocked?: string | undefined;
  /** `blocked` is a read under way: the press spins for it and the card says no line. */
  readonly waits?: boolean | undefined;
  /** Asks again what was decided, where HQ did not answer (`blocked` says so). */
  readonly onReadAgain?: (() => void) | undefined;
  /** Whether the viewer may reveal it again once it hid. */
  readonly mayReveal: boolean;
  /** Whether pressing again may help where it failed; one HQ will not record never will. */
  readonly mayRetry: boolean;
  readonly onReveal: () => void;
  readonly onNotNow: () => void;
  readonly onHide: () => void;
  /** While Zerops wants the person to confirm it's them: the press that opens its window. */
  readonly confirm?: ReactNode;
  /** Why the person's Not now was not kept, in HQ's words. */
  readonly refusal?: string | undefined;
}

export function RevealAskCard(props: RevealAskCardProps) {
  const { proposal, state, tier } = props;
  const action =
    state.kind === "working" && state.pressed === null ? (
      props.confirm
    ) : props.value !== null ? (
      <InlineButton tone="act" onClick={props.onHide}>
        Hide
      </InlineButton>
    ) : state.kind === "failed" && props.mayRetry ? (
      <Button onClick={props.onReveal} variant="secondary">
        Try again
      </Button>
    ) : state.kind === "done" && props.mayReveal ? (
      // Its line once told: the way on is a link in it.
      <InlineButton tone="act" disabled={props.blocked !== undefined} onClick={props.onReveal}>
        Reveal again
      </InlineButton>
    ) : undefined;
  return (
    <div data-proposal={proposal.id} data-proposal-kind={proposal.kind}>
      <AskCard
        askId={proposal.id}
        onNotNow={props.onNotNow}
        footer={
          <AskFooter
            action={action}
            destructive={tier === "production"}
            main={{
              label: revealPress(tier),
              onPress: props.onReveal,
              disabled: props.blocked !== undefined,
              waitsFor: props.waits === true ? props.blocked : undefined,
            }}
            state={state}
          />
        }
        note={
          (props.waits === true ? undefined : blockedNote(props.blocked, props.onReadAgain)) ??
          "Only on your screen"
        }
        kind="reveal"
        state={state.kind}
        title={proposal.summary}
        where={proposalAskWhere(proposal, tier, props.homeProjectId)}
        why={
          proposal.reason === undefined || proposal.reason.trim() === ""
            ? null
            : { who: props.mateName, words: proposal.reason }
        }
      >
        {props.value === null ? null : <AskRevealed onHide={props.onHide} value={props.value} />}
        {props.refusal === undefined ? null : (
          <Text render={<p />} variant="error" role="alert">
            {props.refusal}
          </Text>
        )}
      </AskCard>
    </div>
  );
}
