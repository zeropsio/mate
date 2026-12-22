/**
 * What a Mate proposes, on the ask card: where it acts (Stage or Production where its project is
 * one), what it would do as its title, why in the Mate's words, what exactly — the service, the
 * value (hidden when it is secret), the words and attachment another Mate, or the person's own
 * Chief, would be sent, or the domain's names — and its main press, named for what it does, beside
 * Not now. Decided, the same card says how it went in place, from HQ's decision record: running,
 * done with who and when, failed in the platform's words, or Not now with who and when; an
 * approved domain says how far it is from answering, and opens the project's addresses. Nothing
 * ran before the person approved it. Props only: the container carries out the approval.
 */
import { askedMateNames, type ZeropsProposal } from "@t3tools/client-runtime/zerops/model";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { CheckIcon, ChevronDownIcon, ChevronRightIcon, CircleAlertIcon } from "lucide-react";
import { cn } from "~/lib/utils";
import { FOLD_FADE_MASK, foldsLikeAMessage } from "../../chat/messageFold";
import { useState } from "react";

import { isProduction } from "../../ask/ask.logic";
import { listWords, oneOrMany } from "@t3tools/shared/listWords";
import { AskCard, AskFooter } from "../../ask/AskCard";
import { MateMark } from "../../MateMark";
import { DnsRecords } from "../addresses/DnsRecords";
import { Button, InlineButton } from "../../ui/button";
import { Card } from "../../ui/card";
import { Collapsible, CollapsibleTrigger } from "../../ui/collapsible";
import { Spinner } from "../../ui/spinner";
import { ZeropsOperationEnd } from "../ZeropsOperationEnd";
import { OperationPressSaid } from "../OperationPressSaid";
import type { OperationPresses } from "~/zerops/useOperationPresses";
import { peerAskWhy } from "~/zerops/peerAskWords";
import { blockedNote } from "./BlockedNote";
import {
  chiefMessageTarget,
  proposalAskState,
  proposalAskWhere,
  proposalPress,
  proposalTitle,
  proposalWhere,
  type DomainProposalState,
  type domainProposalRecords,
  type ProposalStage,
} from "./proposal.logic";
import { Text } from "~/components/ui/text";
import { CodeBlock } from "~/components/ui/code-block";

/** The Mate a message goes to, as the menu draws it; absent while the menu does not know it. */
export interface ProposalRecipient {
  readonly name: string;
  readonly tint: MateTintId;
  readonly shape: MateShapeId;
}

export interface ProposalCardProps {
  readonly proposal: ZeropsProposal;
  readonly stage: ProposalStage;
  /** A failed approval's reason, in the platform's words. */
  readonly failure?: string | undefined;
  /** Who proposed it: the reason reads as its words. */
  readonly mateName: string;
  /** `mate.message` only: the Mate it goes to, when the menu knows it. */
  readonly recipient?: ProposalRecipient | undefined;
  /** The source Mate person’s Chief, as the account projection resolved it. */
  readonly chiefTarget?: ReturnType<typeof chiefMessageTarget> | undefined;
  /** Why Approve cannot be pressed yet ("Reading the vault…"); absent when it can. */
  readonly approveBlocked?: string | undefined;
  /** `approveBlocked` is a read under way: Approve spins for it and the card says no line. */
  readonly approveWaits?: boolean | undefined;
  /** Asks again what was decided, where HQ did not answer (`approveBlocked` says so). */
  readonly onReadAgain?: (() => void) | undefined;
  /** Chief ownership is read from the source Mate, before offering any decision. */
  readonly readOnlyReason?: string | undefined;
  readonly onApprove: () => void;
  readonly onDecline: () => void;
  /**
   * The reader may put this ask away and read what it asks though another must send it: a waiting
   * ask of another Mate, read by one who works in this Mate but not in the asked one's project.
   */
  readonly declines?: boolean | undefined;
  /** Running, HQ's operation waits for the approver's fresh sign-in: theirs to continue. */
  readonly onContinue?: (() => void) | undefined;
  /** Ends the waiting effect; given only where HQ offers this reader its end. */
  readonly onEnd?: (() => void) | undefined;
  /** The word on that Continue's button, by what HQ's operation waits on. */
  readonly continuePress?: string | undefined;
  /**
   * That Continue and End as they stand (`useOperationPresses`): working words and hold while HQ
   * takes one, and what HQ said of it under the card's words.
   */
  readonly waiting?: Pick<OperationPresses, "continue" | "end" | "failure" | "line"> | undefined;
  /** `mate.message` and `chief.message`: opens the Mate it went to. */
  readonly onOpenRecipient?: (() => void) | undefined;
  /** `chief.message` where the person has no Chief: setting one up stands in for Approve. */
  readonly onSetUpChief?: (() => void) | undefined;
  /** Why the person's last decision was not kept, in HQ's or the platform's words. */
  readonly refusal?: string | undefined;
  /** `domain.add`, approved: how far its domains are from answering, once the project shows them. */
  readonly domainState?: DomainProposalState | undefined;
  /** `domain.add`, approved: the records its domains still need at the DNS provider. */
  readonly domainRecords?: ReturnType<typeof domainProposalRecords> | undefined;
  /** `domain.add`, approved: opens the project's addresses. */
  readonly onOpenAddresses?: (() => void) | undefined;
  /**
   * `access.set`: who gets which level on which project, one line each with what changes from
   * today, and the projects it never writes, each saying why.
   */
  readonly access?:
    | { readonly lines: ReadonlyArray<string>; readonly dropped: ReadonlyArray<string> }
    | undefined;
  /** Stage or Production, where the proposal's project is one of its application's environments. */
  readonly tier?: "stage" | "production" | null;
  /** The conversation's own project: a proposal acting there acts in this Mate. */
  readonly homeProjectId?: string | null;
  /** Who decided it, by name, and when, as HQ's decision record says. */
  readonly decidedBy?: string | null;
  readonly decidedAt?: string | null;
  /** A done one's further words, as HQ keeps them: "app restarted". */
  readonly doneWords?: string | undefined;
  /**
   * `env.set`: the running services it restarts once set, and those that run nothing now — said
   * before the press, so the person knows what it restarts.
   */
  readonly restarts?:
    | { readonly restart: ReadonlyArray<string>; readonly notRunning: ReadonlyArray<string> }
    | undefined;
  /** `env.set`, approved and written: HQ restarting its readers. */
  readonly restartPhase?: { readonly kind: "restarting"; readonly words: string } | undefined;
}

/** Readers that run nothing now, said before the press: nothing restarts them. */
const notRunningWords = (hosts: ReadonlyArray<string>): string =>
  `${listWords(hosts)} ${oneOrMany(hosts.length, "runs", "run")} nothing now, so ${oneOrMany(hosts.length, "it reads", "they read")} it when ${oneOrMany(hosts.length, "it next starts", "they next start")}.`;

/** A secret value is never drawn: the card says it is hidden. */
const HIDDEN_VALUE = "••••••••";

/**
 * A message's title names the asked Mate as the person knows it: zcp's summary may carry its
 * "Project - Mate" listing name, which the menu says as "Project · Mate".
 */
function askedTitle(summary: string, listed: string, known: string | undefined): string {
  const name = known ?? askedMateNames({ mateName: listed }).mate;
  return name === listed ? summary : summary.replace(listed, name);
}

export function ProposalCard(props: ProposalCardProps) {
  const { proposal, stage } = props;
  const tier = props.tier ?? null;
  const chiefTarget =
    proposal.kind === "chief.message"
      ? (props.chiefTarget ?? { kind: "unknown" as const })
      : undefined;
  const where = proposalAskWhere(proposal, tier, props.homeProjectId ?? null);
  const phase = stage === "running" ? props.restartPhase : undefined;
  const state: ReturnType<typeof proposalAskState> =
    phase !== undefined
      ? { kind: "working", words: phase.words, pressed: "main" }
      : proposalAskState({
          proposal,
          stage,
          failure: props.failure,
          readOnlyReason: props.readOnlyReason,
          by: props.decidedBy ?? null,
          at: props.decidedAt ?? null,
          doneWords: props.doneWords,
        });
  const restartNames = props.restarts?.restart ?? [];
  const title =
    stage === "open" && proposal.kind === "chief.message" && chiefTarget?.kind === "none"
      ? "This Mate has no Chief to ask."
      : stage === "open" && proposal.kind === "chief.message" && chiefTarget?.kind === "unknown"
        ? "Finding this Mate's Chief…"
        : stage === "open" && restartNames.length > 0
          ? `${proposalTitle(proposal)}, then restart ${listWords(restartNames)}`
          : proposal.kind === "mate.message"
            ? askedTitle(
                proposalTitle(proposal),
                proposal.params.to.mateName,
                props.recipient?.name,
              )
            : proposalTitle(proposal);
  // A waiting ask of another Mate: whoever may send it presses here, reading along or not.
  const readerPresses =
    proposal.kind === "mate.message" &&
    (props.readOnlyReason === undefined || props.declines === true);
  const main =
    props.onSetUpChief !== undefined
      ? { label: "Set up Chief", onPress: props.onSetUpChief }
      : chiefTarget !== undefined && chiefTarget.kind !== "chief"
        ? null
        : {
            label:
              proposal.kind === "mate.message"
                ? `Send to ${props.recipient?.name ?? askedMateNames(proposal.params.to).mate}`
                : proposalPress(proposal, tier),
            onPress: props.onApprove,
            disabled: props.approveBlocked !== undefined,
            waitsFor: props.approveWaits === true ? props.approveBlocked : undefined,
          };
  const decided = stage === "done" || stage === "unseen";
  const action =
    stage === "running" && (props.onContinue !== undefined || props.onEnd !== undefined) ? (
      <>
        {props.onContinue === undefined ? null : (
          <Button
            aria-busy={props.waiting?.continue?.busy === true || undefined}
            disabled={props.waiting?.continue?.held === true}
            onClick={props.onContinue}
            variant="secondary"
          >
            {props.waiting?.continue?.word ?? props.continuePress ?? "Continue"}
          </Button>
        )}
        {props.onEnd === undefined ? null : (
          <ZeropsOperationEnd
            busy={props.waiting?.end?.busy}
            disabled={props.waiting?.end?.held}
            kind="proposal_effect"
            name="this approved action"
            onEnd={props.onEnd}
          />
        )}
      </>
    ) : stage === "done" && props.onOpenRecipient !== undefined ? (
      // Its line once told: the way on is a link in it.
      proposal.kind === "mate.message" ? (
        <InlineButton onClick={props.onOpenRecipient}>
          Open {props.recipient?.name ?? proposal.params.to.mateName}
        </InlineButton>
      ) : proposal.kind === "chief.message" ? (
        <InlineButton onClick={props.onOpenRecipient}>Open Chief</InlineButton>
      ) : undefined
    ) : proposal.kind === "domain.add" && decided && props.onOpenAddresses !== undefined ? (
      <InlineButton onClick={props.onOpenAddresses}>Open addresses</InlineButton>
    ) : undefined;
  // What exactly it would do: unfolded under its head while it waits on the reader, gone once decided.
  const body = proposalBody({
    access: props.access,
    proposal,
    chiefTarget: stage === "open" ? chiefTarget : undefined,
  });
  return (
    <div data-proposal={proposal.id} data-proposal-kind={proposal.kind} data-proposal-stage={stage}>
      <AskCard
        askId={proposal.id}
        onNotNow={props.onDecline}
        footer={
          <AskFooter
            readerPresses={readerPresses}
            action={action}
            // Production carries the risk, where the ask acts on it (an application's access is no
            // one environment's); stopping takes a service offline anywhere.
            destructive={
              (where !== null && isProduction(where)) || proposal.kind === "service.stop"
            }
            // While its approval runs the presses stand, held, the main one saying what runs.
            main={main}
            state={state}
          />
        }
        note={
          stage === "open" && props.onSetUpChief === undefined && props.approveWaits !== true
            ? blockedNote(props.approveBlocked, props.onReadAgain)
            : undefined
        }
        details={body ?? undefined}
        kind={proposal.kind}
        readerPresses={readerPresses}
        mayWithdraw={readerPresses}
        state={state.kind}
        title={title}
        where={where}
        why={
          proposal.reason === undefined ||
          proposal.reason.trim() === "" ||
          proposal.kind === "mate.message"
            ? null
            : { who: props.mateName, words: proposal.reason }
        }
      >
        {proposal.kind === "mate.message" && stage === "open" ? (
          <PeerAskWords
            attachment={proposal.params.attachment}
            why={
              proposal.reason === undefined || proposal.reason.trim() === ""
                ? undefined
                : peerAskWhy(proposal.reason)
            }
            words={proposal.params.words}
          />
        ) : null}
        {stage === "open" && (props.restarts?.notRunning.length ?? 0) > 0 ? (
          <Text render={<p />} variant="note" data-proposal-not-running>
            {notRunningWords(props.restarts?.notRunning ?? [])}
          </Text>
        ) : null}
        {stage === "running" ? <OperationPressSaid presses={props.waiting} /> : null}
        {stage === "open" && props.refusal !== undefined ? (
          <Text render={<p />} variant="error" role="alert">
            {props.refusal}
          </Text>
        ) : null}
        {proposal.kind === "domain.add" && decided ? (
          <DomainProgress {...props} stage={stage} />
        ) : null}
      </AskCard>
    </div>
  );
}

/** What exactly it would do, where there is more to show than its title; `null` where not. */
function proposalBody({
  access,
  proposal,
  chiefTarget,
}: {
  readonly access: ProposalCardProps["access"];
  readonly proposal: ZeropsProposal;
  readonly chiefTarget: ProposalCardProps["chiefTarget"];
}) {
  if (proposal.kind === "access.set") {
    if (access === undefined) return null;
    return (
      <div className="grid min-w-0 gap-1.5 text-caption">
        <Card className="min-w-0" variant="inset">
          <ul className="grid min-w-0 gap-1 px-3 py-2" data-proposal-access>
            {access.lines.map((line) => (
              <li className="min-w-0 wrap-anywhere text-foreground" key={line}>
                {line}
              </li>
            ))}
          </ul>
        </Card>
        {access.dropped.length === 0 ? null : (
          <ul className="grid min-w-0 gap-0.5 text-muted-foreground" data-proposal-left-out>
            {access.dropped.map((line) => (
              <li className="min-w-0 wrap-anywhere" key={line}>
                Left out: {line}
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }
  if (proposal.kind === "env.set") {
    const { key, value, secret } = proposal.params;
    return (
      <Card className="min-w-0" variant="inset">
        <div
          className="flex min-w-0 items-baseline gap-2 px-3 py-2 font-mono text-caption"
          data-proposal-value
        >
          <span className="shrink-0 font-medium text-foreground">{key}</span>
          <span className="shrink-0 text-muted-foreground">=</span>
          {secret ? (
            <span className="min-w-0 truncate text-muted-foreground" data-proposal-value-hidden>
              {HIDDEN_VALUE} <span className="font-sans">hidden</span>
            </span>
          ) : (
            <span className="min-w-0 break-all text-foreground">{value}</span>
          )}
        </div>
      </Card>
    );
  }
  if (proposal.kind === "chief.message") {
    const { words, attachment } = proposal.params;
    return (
      <div className="grid min-w-0 gap-2">
        {chiefTarget !== undefined && chiefTarget.kind !== "chief" ? null : (
          <div className="flex min-w-0 items-center gap-2 text-caption" data-proposal-recipient>
            <MateMark className="h-4 w-3.5 shrink-0" />
            <span className="min-w-0 truncate font-medium text-foreground">Ask your Chief</span>
          </div>
        )}
        <Words words={words} />
        {attachment === undefined ? null : <Attachment {...attachment} />}
      </div>
    );
  }
  if (proposal.kind === "domain.add") {
    return (
      <Text render={<p />} variant="note" data-proposal-where>
        {proposalWhere(proposal)}
      </Text>
    );
  }
  return null;
}

/**
 * A question to another Mate, while it waits on the reader: its own words first, read without a
 * press and folded past a message's length as every message is (Show more opens the rest in
 * place), then why it waits on one short line, then the presses.
 */
function PeerAskWords({
  words,
  attachment,
  why,
}: {
  readonly words: string;
  readonly attachment: { readonly title: string; readonly text: string } | undefined;
  readonly why: string | undefined;
}) {
  const [expanded, setExpanded] = useState(false);
  const folds = foldsLikeAMessage(words);
  const folded = folds && !expanded;
  return (
    <div className="grid min-w-0 gap-2" data-proposal-question>
      <Card className="min-w-0" variant="inset">
        <p
          className={cn(
            "min-w-0 px-3 py-2 text-body whitespace-pre-wrap wrap-anywhere text-foreground",
            folded && "max-h-44 overflow-hidden",
          )}
          data-proposal-words
          data-proposal-words-folded={folded ? "true" : "false"}
          style={
            folded ? { WebkitMaskImage: FOLD_FADE_MASK, maskImage: FOLD_FADE_MASK } : undefined
          }
        >
          {words}
        </p>
      </Card>
      {folds ? (
        <Text className="flex min-w-0" render={<div />} variant="voice">
          <InlineButton
            aria-expanded={expanded}
            onClick={() => setExpanded((shown) => !shown)}
            tone="muted"
          >
            {expanded ? "Show less" : "Show more"}
            <ChevronDownIcon
              aria-hidden="true"
              className={expanded ? "ms-0.5 rotate-180" : "ms-0.5"}
            />
          </InlineButton>
        </Text>
      ) : null}
      {attachment === undefined ? null : <Attachment {...attachment} />}
      {why === undefined ? null : (
        <Text render={<p />} variant="remark" data-ask-why>
          {why}
        </Text>
      )}
    </div>
  );
}

/** Quoted, not paraphrased: this is the text being authorised. */
function Words({ words }: { readonly words: string }) {
  return (
    <Card className="min-w-0" variant="inset">
      <p
        className="min-w-0 px-3 py-2 text-body whitespace-pre-wrap wrap-anywhere text-foreground"
        data-proposal-words
      >
        {words}
      </p>
    </Card>
  );
}

/** Something handed along, folded under its title until asked for: a log, an import. */
function Attachment({ title, text }: { readonly title: string; readonly text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Collapsible
      render={<div className="grid min-w-0 gap-1.5" />}
      data-proposal-attachment
      onOpenChange={setOpen}
      open={open}
    >
      <CollapsibleTrigger className="flex min-w-0 items-center gap-1 text-start text-caption text-muted-foreground hover:text-foreground">
        <ChevronRightIcon
          aria-hidden="true"
          className={open ? "size-3.5 shrink-0 rotate-90" : "size-3.5 shrink-0"}
        />
        <span className="min-w-0 truncate">{title}</span>
      </CollapsibleTrigger>
      {open ? (
        <CodeBlock height="md" wrap={false}>
          {text}
        </CodeBlock>
      ) : null}
    </Collapsible>
  );
}

/**
 * An approved domain: how far it is from answering, as the project's addresses show it, and the
 * records it still needs at the DNS provider.
 */
function DomainProgress(props: ProposalCardProps & { readonly stage: "done" | "unseen" }) {
  const { domainState, domainRecords } = props;
  if (domainState === undefined && domainRecords === undefined) return null;
  const tone = domainState?.tone;
  return (
    <div className="grid gap-3">
      {domainState === undefined ? null : (
        <p
          className={
            tone === "problem"
              ? "flex min-w-0 items-start gap-1.5 text-body text-status-failed-text"
              : "flex min-w-0 items-center gap-1.5 text-body text-muted-foreground"
          }
          data-proposal-domain={tone}
          role="status"
        >
          {tone === "working" ? <Spinner size="xs" /> : null}
          {tone === "live" ? (
            <CheckIcon aria-hidden="true" className="size-3.5 shrink-0 text-status-ok-text" />
          ) : null}
          {tone === "problem" ? (
            <CircleAlertIcon aria-hidden="true" className="size-3.5 shrink-0" />
          ) : null}
          {domainState.words}
        </p>
      )}
      {domainRecords === undefined ? null : <DnsRecords {...domainRecords} />}
    </div>
  );
}
