/**
 * A change's address in a conversation, drawn as the change it names.
 *
 * A Mate writes its change's address at HQ into its message, and that message
 * is frozen the moment it is written: "two pull requests wait for review" goes on
 * saying so an hour after both landed, and the reader has only the bare url to
 * go on (the owner, 2026-09-20: "when I read this and nothing else while its
 * merged its hella confusing").
 *
 * So the url is replaced by the change, with the word that is true now. The
 * sentence around it still says what the Mate said — it is a record of what it
 * knew — and the change beside it says where things actually stand.
 *
 * It renders its children unchanged for every address it cannot claim: another
 * HQ, an organization whose official HQ is not known yet, a session with no flow. A chip is only ever an improvement on a
 * link it is certain about.
 *
 * A change at the official HQ is drawn from its address at once — its
 * application and number are in it — and takes its word from the
 * flow, or from HQ for one the flow does not carry (`useLinkedChange`).
 */
import { foldedStop, foldLead } from "@t3tools/client-runtime/zerops/work/changeFold";
import { flowStandingLine, type FlowPullRequest } from "@t3tools/client-runtime/zerops";
import { appChangeFolds } from "@t3tools/client-runtime/data/projections/work";
import { WORK_CARD_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import type { ChangeFold } from "@t3tools/client-runtime/data/projections/work";
import { Atom } from "effect/reactivity";
import { parseChangeUrl } from "@t3tools/shared/hqChanges";
import type { ServiceStatusToneId } from "@t3tools/shared/brand";
import { createContext, useContext, useMemo, type ReactNode } from "react";

import { cn } from "~/lib/utils";
import { AppLinkContext } from "../ServiceBrowserLink";
import { ChangeGlyph } from "./board/ChangeGlyph";
import { Button, InlineButton } from "../ui/button";
import { Dot } from "../ui/dot";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { useAppsChanges, useHqAddress } from "../../zerops/projectFlows";
import { useLinkedChange } from "../../zerops/useLinkedChange";
import { useMarkedLine } from "../../zerops/useMarkedLine";
import { useOpenReview } from "../../zerops/review";
import { useAccountOrgId, useProjection } from "../../zerops/accountData";
import { Text } from "~/components/ui/text";

/**
 * When the message a chip stands in was written: a change that landed after
 * it wears a dot, so the sentence's "waiting for review" and the chip's
 * landed glyph read as history, not a contradiction.
 */
export const ChangeChipMomentContext = createContext<string | null>(null);

const NO_FOLDS = Atom.make<Readonly<Record<number, ChangeFold>>>({});

const TONE_GLYPH: Record<ServiceStatusToneId, string> = {
  ok: "text-status-ok",
  busy: "text-status-busy",
  attention: "text-status-attention",
  failed: "text-status-failed",
  off: "text-muted-foreground",
};

export function ZeropsChangeLinkChip(props: {
  readonly href: string | undefined;
  /** In a Mate's answer in its conversation: a press opens the change's sheet. */
  readonly inAnswer: boolean;
  readonly words?: ReactNode;
  readonly children: ReactNode;
}) {
  const hqAddress = useHqAddress();
  const link =
    props.href === undefined || hqAddress === undefined
      ? null
      : parseChangeUrl(props.href, hqAddress);
  return <ChangeLinkChip {...props} link={link} />;
}

/** A change's link HQ answered with no change for: the link stays, and beside it what HQ said. */
export function UnreadChangeLink({
  number,
  read,
  children,
}: {
  readonly number: number;
  readonly read: {
    readonly kind: "gone" | "refused" | "unavailable";
    readonly reason?: string;
    readonly readAgain?: (() => void) | undefined;
  };
  readonly children: ReactNode;
}) {
  return (
    <span className="inline-flex flex-wrap items-baseline gap-1">
      {children}
      {read.kind === "gone" ? (
        <Text variant="description">{`There is no change #${String(number)}`}</Text>
      ) : read.kind === "refused" ? (
        // An answer, not a fault: asking again changes nothing.
        <Text variant="description">HQ doesn't show you this change</Text>
      ) : (
        <Tooltip>
          <TooltipTrigger render={<Text variant="description" />}>
            This change could not be read
          </TooltipTrigger>
          <TooltipPopup>{read.reason}</TooltipPopup>
        </Tooltip>
      )}
      {read.readAgain === undefined ? null : (
        <Button variant="ghost" size="xs" onClick={read.readAgain}>
          Read again
        </Button>
      )}
    </span>
  );
}

function ChangeLinkChip({
  href,
  link,
  inAnswer,
  words,
  children,
}: {
  readonly href: string | undefined;
  readonly inAnswer: boolean;
  /** The change the href names (`parseChangeUrl`), read once by `ZeropsChangeLinkChip`. */
  readonly link: { readonly appId: string; readonly number: number } | null;
  /**
   * The link's own words — a Mate's "[site pull request](…)" — which the chip
   * keeps in place of the change's line: the sentence was written around them.
   */
  readonly words?: ReactNode;
  readonly children: ReactNode;
}) {
  const openInApp = useContext(AppLinkContext);
  const openReview = useOpenReview();
  const writtenAt = useContext(ChangeChipMomentContext);

  // The application's open changes and its newest landed ones, held while the chip is drawn.
  const appId = link?.appId;
  const { changes } = useAppsChanges(useMemo(() => (appId === undefined ? [] : [appId]), [appId]));
  const orgId = useAccountOrgId();
  const folds = useProjection(
    appChangeFolds,
    orgId === null || appId === undefined ? null : { orgId, appId },
    NO_FOLDS,
  );
  const flow = appId === undefined ? undefined : changes.get(appId);
  const named = (entry: FlowPullRequest) => entry.number === link?.number;
  const held = flow?.pullRequests.find(named) ?? flow?.merged.find(named);
  // Only a change the flow does not carry is asked for, once its application's detail answered.
  const landed = useLinkedChange(link, held !== undefined);
  const pull = held ?? (landed.kind === "read" ? landed.pull : undefined);
  // Drawn from the url while HQ is still answering: the number is in the
  // address, so the chip does not have to arrive as a
  // full-width url that turns into a chip a moment later. Only the word waits.
  // Missing, refused and unavailable are answers, shown beside the original link.
  const reading =
    pull === undefined && link !== null && (landed.kind === "idle" || landed.kind === "reading");
  // Its work gone into another change (folded, or carried by its landing), it stands as that
  // change does and says so; it leads there once that change's landing carried it (`foldLead`).
  const fold = link === null ? undefined : folds[link.number];
  const into = fold?.into;
  const holder =
    into === undefined
      ? undefined
      : (flow?.pullRequests.find((entry) => entry.number === into) ??
        flow?.merged.find((entry) => entry.number === into));
  // The state is a glyph of one size, never a word of its own width: a change
  // landing reflows nothing in the sentence around it. The words are the
  // tooltip's.
  const stands = into === undefined ? pull : holder;
  const row = useMarkedLine(appId, stands === undefined ? undefined : flowStandingLine(stands));
  if (pull === undefined && !reading) {
    if (landed.kind === "gone" || landed.kind === "refused" || landed.kind === "unavailable") {
      return (
        <UnreadChangeLink number={link?.number ?? 0} read={landed}>
          {children}
        </UnreadChangeLink>
      );
    }
    return children;
  }

  const line = pull?.line ?? `#${String(link?.number ?? 0)}`;
  const work = row?.step.state;
  const kind =
    work === "merged" || work === "live" ? "landed" : work === "ended" ? "closed" : "open";
  const state =
    fold !== undefined
      ? {
          word: WORK_CARD_WORDS.foldedInto(fold),
          tone: row?.ink ?? (foldedStop(fold) === 3 ? ("ok" as const) : ("busy" as const)),
          kind: foldedStop(fold) === 3 ? ("landed" as const) : kind,
        }
      : row?.words === undefined
        ? undefined
        : { word: row.words, tone: row.ink, kind };
  const leads = link === null ? null : foldLead(link.number, fold);
  const address = (leads !== link?.number ? holder?.url : undefined) ?? href;
  // In an answer, a press opens the change's sheet, wherever its card stands; elsewhere the
  // address opens in the app.
  const follow =
    inAnswer && link !== null && leads !== null
      ? (from: HTMLElement) =>
          openReview({ kind: "change", groupId: link.appId, number: leads }, { from })
      : address === undefined
        ? null
        : (openInApp?.(address) ?? null);
  const landedSince =
    pull?.merged === true &&
    writtenAt !== null &&
    pull.mergedAt !== undefined &&
    Date.parse(pull.mergedAt) > Date.parse(writtenAt);
  const glyph = state?.kind === "landed" ? "merged" : state?.kind === "closed" ? "dropped" : "open";
  const chip = (
    <InlineButton
      data-zerops-change-state={state === undefined ? "reading" : state.kind}
      data-zerops-change-since={landedSince ? "landed" : undefined}
      data-zerops-change-chip={`#${String(pull?.number ?? link?.number ?? 0)}`}
      onClick={(event) => {
        if (
          !follow ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        event.preventDefault();
        follow(event.currentTarget);
      }}
      render={<a href={address} rel="noopener noreferrer" target="_blank" />}
      tone="plain"
    >
      <span className="relative inline-flex shrink-0 self-center [--mark-ground:var(--color-muted)]">
        <ChangeGlyph
          className={cn(
            "size-3",
            state === undefined ? "text-muted-foreground" : TONE_GLYPH[state.tone],
          )}
          state={glyph}
        />
        {landedSince ? <Dot corner="top-end" size="sm" tone="info" /> : null}
      </span>
      <span className="font-medium">{words ?? line}</span>
      {state === undefined ? null : (
        <span className="sr-only">{`, ${landedSince ? "Merged after this message" : state.word}`}</span>
      )}
    </InlineButton>
  );
  if (state === undefined) return chip;
  return (
    <Tooltip>
      <TooltipTrigger render={chip} />
      <TooltipPopup side="top">
        {landedSince ? "Merged after this was written" : state.word}
      </TooltipPopup>
    </Tooltip>
  );
}
