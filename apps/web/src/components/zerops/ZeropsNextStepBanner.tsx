import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import {
  changeReviewReceipt,
  mateStandingStrip,
  mateStartingFrom,
  mateStartQuestion,
  waitingTone,
  type CheckoutLease,
  type MateStandingLine,
  type MateStandingStrip,
  type MateStartQuestion,
  type MateStartingFrom,
  type WaitingTone,
} from "@t3tools/client-runtime/zerops";
import type { OrchestrationThreadShell, ScopedThreadRef } from "@t3tools/contracts";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { repoOfUrl } from "@t3tools/shared/hqChanges";
import { ArrowUpRightIcon, ChevronRightIcon, ChevronUpIcon, XIcon } from "lucide-react";
import {
  useReducer,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react";

import { Button, InlineButton } from "~/components/ui/button";
import { Row } from "~/components/ui/row";
import {
  Sheet,
  SheetClose,
  SheetHeader,
  SheetPanel,
  SheetPopup,
  SheetTitle,
  SheetTrigger,
} from "~/components/ui/sheet";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { toastManager } from "~/lib/toasts";
import { useAccountOperationsOptional } from "~/zerops/accountOperations";
import { pullRequestName } from "~/zerops/automatedMate.logic";
import { dismissComposerReview, dismissedComposerReview } from "~/zerops/composerReviewDismissal";
import { useOpenReview } from "~/zerops/review";
import { REVIEW_ALL_LABEL } from "~/zerops/reviewQueue.logic";
import type { useZeropsMateStanding } from "~/zerops/useZeropsMateNextStep";
import { useZeropsMateDirectory } from "~/zerops/useZeropsMates";
import { zeropsMateAt } from "~/zerops/mateIdentities";
import { writeTrouble, type ZeropsWrite } from "~/zerops/zeropsWrite";
import { changeCardId, showAskInConversation, useAskCardsInView } from "../ask/askReveal";
import { startAskRows, type StartAskPlace } from "../ask/startAsk.logic";
import { ChangeGlyph } from "./board/ChangeGlyph";
import { MateFace } from "./primitives";

type OpenLine = (line: MateStandingLine, from: HTMLElement) => void;
type AskMate = (row: MateStandingLine) => Promise<void>;
/** The address a row's change runs at, said after where it stands; none, nothing said. */
export type StandingAddress = (
  row: Pick<MateStandingLine, "repository" | "number">,
) => { readonly host: string; readonly url: string } | undefined;

function GitHubLink({ github }: { readonly github: NonNullable<MateStandingLine["github"]> }) {
  return (
    // A quiet fact that opens what it names: the line's state keeps the eye.
    <InlineButton render={<a href={github.url} rel="noreferrer" target="_blank" />} tone="muted">
      {pullRequestName(github)} on GitHub
    </InlineButton>
  );
}

/**
 * A change's line after its title, as every row says it: its number, where it stands in the ink of
 * its state, and what the row adds — a few facts, or its pull request on GitHub.
 */
function StandingFacts({
  row,
  facts,
  origin = "",
}: {
  readonly row: MateStandingLine;
  readonly facts: MateStandingStrip["facts"];
  /** How it came to be, said by a change's one row; a row among several leaves it to the review. */
  readonly origin?: string;
}) {
  return (
    <>
      <span className="tabular-nums">#{row.number}</span>
      {row.state === undefined ? null : (
        <>
          {" · "}
          <span className={row.tone === "attention" ? "text-status-attention-text" : undefined}>
            {row.state}
          </span>
        </>
      )}
      {origin === "" ? null : <> · {origin}</>}
      {facts === "" ? null : typeof facts === "string" ? (
        <> · {facts}</>
      ) : (
        <>
          {" · "}
          <GitHubLink github={facts.github} />
          {facts.after}
        </>
      )}
    </>
  );
}

/**
 * The Review pill's list: each change two lines — its title whole on the first, its number and
 * where it stands on the second — and one press at the row's end, every row's on one edge. The
 * whole row opens it too. Asking its Mate to mend a conflict is a quiet press after where it
 * stands, never a second button beside Review. (The strip lists its changes as `StandingLines`.)
 */
export function MateStandingList({
  rows,
  onOpen,
  onAskMate,
  addressOf,
}: {
  readonly rows: ReadonlyArray<MateStandingLine>;
  readonly onOpen: OpenLine;
  readonly onAskMate?: AskMate | undefined;
  /** Where a row's change runs (the top bar's track: a Preview's address). */
  readonly addressOf?: StandingAddress | undefined;
}) {
  // Where some rows wait for the reader, the rest step back: the dark rows are the count.
  const someAsk = rows.some((row) => row.asks);
  return (
    <ul className={LIST}>
      {rows.map((row) => {
        const address = addressOf?.(row);
        return (
          <li
            className={LIST_ROW}
            data-composer-top-line=""
            key={JSON.stringify([row.repository, row.number])}
          >
            <Row
              className="row-start-1 items-center"
              columns
              data-press=""
              onClick={(event: MouseEvent<HTMLElement>) => {
                onOpen(row, event.currentTarget);
              }}
              pressable
              render={<div />}
            >
              <span className="col-start-1 grid min-w-0">
                <span
                  className={
                    someAsk && !row.asks
                      ? "truncate text-body leading-5 font-medium text-muted-foreground max-sm:line-clamp-2 max-sm:whitespace-normal"
                      : "truncate text-body leading-5 font-medium text-foreground max-sm:line-clamp-2 max-sm:whitespace-normal"
                  }
                >
                  {row.title}
                </span>
                {/* On a phone its line wraps: the press in it is never cut away. */}
                <span className="truncate text-line leading-4.5 text-muted-foreground tabular-nums max-sm:whitespace-normal">
                  <StandingFacts facts="" row={row} />
                  {row.askMate === undefined || onAskMate === undefined ? null : (
                    <>
                      {" · "}
                      <StandingAskLink
                        key={row.askMate.expectedVersion}
                        label={row.askMate.label}
                        send={() => onAskMate(row)}
                      />
                    </>
                  )}
                </span>
                {address === undefined ? null : (
                  // Its own line: an address is never cut to fit where the change stands.
                  <span className="flex min-w-0 text-line leading-4.5">
                    <InlineButton
                      aria-label={`Open ${address.host}`}
                      className="min-w-0"
                      onClick={(event) => {
                        event.stopPropagation();
                      }}
                      render={<a href={address.url} rel="noreferrer" target="_blank" />}
                      tone="muted"
                    >
                      <span className="truncate">{address.host}</span>
                      <ArrowUpRightIcon aria-hidden="true" />
                    </InlineButton>
                  </span>
                )}
              </span>
            </Row>
            <span className={LIST_SEAT}>
              <Button
                onClick={(event) => {
                  onOpen(row, event.currentTarget);
                }}
                size="sm"
                variant={row.asks ? "secondary" : "ghost"}
              >
                {row.button}
              </Button>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** The list: a row's words, and its press at its end; 2 px between rows, no rule. */
const LIST =
  "-mx-2 m-0 grid min-w-0 list-none grid-cols-[minmax(0,1fr)_auto] gap-y-0.5 p-0 [--row-pad-x:--spacing(2)] [--row-pad-y:--spacing(1.75)]";
/** A row: its press across it, its button over it; it stays lit while its press is pointed at. */
const LIST_ROW =
  "group/line relative col-span-full grid min-w-0 grid-cols-subgrid [&:hover>[data-press]]:bg-item-hover";
const LIST_SEAT = "z-1 col-start-2 row-start-1 ms-3 me-2 self-center justify-self-end";

/** Asking the Mate to mend what stands in the change's way: a press in the row's own line. */
function StandingAskLink({
  label,
  send,
}: {
  readonly label: string;
  readonly send: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <InlineButton
      disabled={busy}
      onClick={(event) => {
        // The row under it opens the change; this press asks the Mate instead.
        event.stopPropagation();
        setBusy(true);
        void send().finally(() => setBusy(false));
      }}
    >
      {label}
    </InlineButton>
  );
}

function StandingPressButton({
  label,
  send,
}: {
  readonly label: string;
  readonly send: (() => Promise<void>) | undefined;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      disabled={busy || send === undefined}
      onClick={() => {
        if (send === undefined) return;
        setBusy(true);
        void send().finally(() => setBusy(false));
      }}
      size="xs"
      variant="secondary"
    >
      {label}
    </Button>
  );
}

function NotNowButton({
  send,
}: {
  readonly send: ((retryOf: string | undefined) => Promise<string | undefined>) | undefined;
}) {
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [retryOf, setRetryOf] = useState<string>();
  return (
    <Button
      disabled={busy || send === undefined}
      onClick={() => {
        if (send === undefined || inFlight.current) return;
        inFlight.current = true;
        setBusy(true);
        void send(retryOf)
          .then(setRetryOf)
          .finally(() => {
            inFlight.current = false;
            setBusy(false);
          });
      }}
      size="xs"
      variant="secondary"
    >
      Not now
    </Button>
  );
}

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

/**
 * What stands on top of the composer (`mateStandingStrip`). One change is one row, as the Board
 * draws it: its Mate, its title over its number, state and facts, and its one press. Several are
 * headed by how many wait for the reader (`waitingHead`), with the one press that reviews them,
 * and listed one pressable line each (`StandingLines`); on a phone the head stands alone and its
 * chevron opens the lines as a sheet, whose head also puts the strip away.
 */
export function ZeropsNextStepStrip({
  strip,
  tint,
  shape,
  onOpen,
  onReviewAll,
  onStop,
  onAskMate,
  onNotNow,
  onDismiss,
}: {
  readonly strip: MateStandingStrip;
  readonly tint: MateTintId;
  readonly shape?: MateShapeId | undefined;
  readonly onOpen: (row: MateStandingLine, from: HTMLElement, base?: number) => void;
  readonly onReviewAll?: (rows: ReadonlyArray<MateStandingLine>, from: HTMLElement) => void;
  readonly onStop?: ((row: MateStandingLine) => Promise<void>) | undefined;
  readonly onAskMate?: AskMate | undefined;
  readonly onNotNow?:
    | ((row: MateStandingLine, retryOf: string | undefined) => Promise<string | undefined>)
    | undefined;
  readonly onDismiss?: () => void;
}) {
  const asking = strip.asking.length > 0;
  const { askMate, button, heading, lead, viewBase } = strip;
  const [all, setAll] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const dismiss = (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-label="Put the strip away"
            onClick={onDismiss}
            size="icon-xs"
            variant="ghost"
          />
        }
      >
        <XIcon />
      </TooltipTrigger>
      <TooltipPopup>Put away</TooltipPopup>
    </Tooltip>
  );
  if (heading === undefined)
    return (
      <section aria-label={strip.title} className={STRIP} data-composer-top="review">
        {lead.busy ? (
          <span className="grid size-6 place-items-center text-status-busy">
            <Spinner aria-hidden="true" role="presentation" size="md" />
          </span>
        ) : (
          <MateFace shape={shape} size={24} state={asking ? "needs" : "idle"} tint={tint} />
        )}
        <div className="min-w-0">
          <Text render={<p />} truncate variant="heading">
            {lead.title}
          </Text>
          <Text render={<p />} variant="remark">
            <StandingFacts facts={strip.facts} origin={lead.origin} row={lead} />
          </Text>
        </div>
        <div className="flex items-center gap-1.5">
          {askMate === undefined ? null : (
            <StandingPressButton
              key={JSON.stringify([lead.repository, lead.number, askMate.expectedVersion])}
              label={askMate.label}
              send={onAskMate === undefined ? undefined : () => onAskMate(lead)}
            />
          )}
          {button === "Stop" ? (
            <StandingPressButton
              key={lead.stop?.buildId}
              label="Stop"
              send={onStop === undefined ? undefined : () => onStop(lead)}
            />
          ) : button === "Not now" ? (
            <NotNowButton
              key={JSON.stringify([lead.repository, lead.number, lead.waitingVersion])}
              send={onNotNow === undefined ? undefined : (retryOf) => onNotNow(lead, retryOf)}
            />
          ) : button === undefined ? null : (
            <Button
              onClick={(event) => {
                onOpen(lead, event.currentTarget, viewBase?.number);
              }}
              size="xs"
              // What asks the reader is a press with an edge; a look at what asks nothing is quiet.
              variant={asking || button === "Ask to merge" ? "secondary" : "ghost"}
            >
              {viewBase?.label ?? button}
            </Button>
          )}
        </div>
        {dismiss}
      </section>
    );
  const lines = all ? strip.rows : strip.lines;
  const hidden = all ? 0 : strip.more;
  const open = (row: MateStandingLine, from: HTMLElement) => {
    setSheetOpen(false);
    onOpen(row, from);
  };
  // The head's one press: Review for the one change that asks, Review all for several.
  const press = (size: "xs" | "md") => {
    const [first] = strip.asking;
    if (heading.press === "review" && first !== undefined)
      return (
        <Button onClick={(event) => open(first, event.currentTarget)} size={size} variant="primary">
          Review
        </Button>
      );
    if (heading.press === "review-all" && onReviewAll !== undefined)
      return (
        <Button
          onClick={(event) => {
            setSheetOpen(false);
            onReviewAll(strip.asking, event.currentTarget);
          }}
          size={size}
          variant="primary"
        >
          {REVIEW_ALL_LABEL}
        </Button>
      );
    return null;
  };
  const headPress = press("xs");
  const sheetPress = press("md");
  return (
    <section aria-label={strip.title} className={STRIP_LINES} data-composer-top="review">
      <MateFace shape={shape} size={24} state={asking ? "needs" : "idle"} tint={tint} />
      <Text render={<p />} truncate variant="heading">
        {heading.words}
      </Text>
      <span className="flex items-center">{headPress}</span>
      <span className="flex max-sm:hidden">{dismiss}</span>
      {/* On a phone the strip is its head alone: its rows open as a sheet from the foot. */}
      <Sheet onOpenChange={setSheetOpen} open={sheetOpen}>
        <span className="flex sm:hidden">
          <SheetTrigger
            render={<Button aria-label="Show the changes" size="icon-xs" variant="ghost" />}
          >
            <ChevronUpIcon />
          </SheetTrigger>
        </span>
        <SheetPopup data-composer-top="review-sheet" showCloseButton={false} side="bottom">
          <SheetHeader>
            <div className="flex min-w-0 items-center gap-2">
              <div className="min-w-0 flex-1">
                <SheetTitle>{heading.words}</SheetTitle>
              </div>
              <Button
                onClick={() => {
                  setSheetOpen(false);
                  onDismiss?.();
                }}
                size="sm"
                variant="ghost-muted"
              >
                Put away
              </Button>
              <SheetClose render={<Button aria-label="Close" size="icon-md" variant="ghost" />}>
                <XIcon />
              </SheetClose>
            </div>
          </SheetHeader>
          <SheetPanel>
            <div className={SHEET_LINES}>
              <StandingLines onOpen={open} rows={strip.rows} />
            </div>
            {sheetPress === null ? null : <div className="grid">{sheetPress}</div>}
          </SheetPanel>
        </SheetPopup>
      </Sheet>
      <div className="col-span-full grid grid-cols-subgrid pt-1 max-sm:hidden">
        <StandingLines onOpen={onOpen} rows={lines} />
        {hidden > 0 ? (
          <Text className="col-start-2 col-end-4 pt-0.5" render={<div />} variant="remark">
            <InlineButton onClick={() => setAll(true)} tone="muted">
              Show {hidden} more
            </InlineButton>
          </Text>
        ) : null}
      </div>
    </section>
  );
}

/** Enter and Space press a row that is a press of its own, as a button's would. */
function pressKeys(event: KeyboardEvent<HTMLElement>) {
  if (event.target !== event.currentTarget) return;
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    event.currentTarget.click();
  }
}

/** A change's mark in the ink of what its row says (`waitingTone`). */
const MARK_INK: Readonly<Record<WaitingTone, string>> = {
  blocks: "text-status-attention",
  asks: "text-foreground",
  moves: "text-status-busy",
  waits: "text-muted-foreground",
};

/**
 * The strip's changes, one line each: the change's mark, its title with the room a button took,
 * its number and where it stands at the line's end (amber only for what blocks), and a chevron:
 * the whole line opens its review, which offers every press the change has (asking its Mate to
 * merge main into it among them). On a phone, where one line cannot hold both, where it stands
 * goes under the title.
 */
function StandingLines({
  rows,
  onOpen,
}: {
  readonly rows: ReadonlyArray<MateStandingLine>;
  readonly onOpen: OpenLine;
}) {
  return (
    <ul className={LINES}>
      {rows.map((row) => (
        <li
          className="col-span-full grid grid-cols-subgrid"
          key={JSON.stringify([row.repository, row.number])}
        >
          <Row
            aria-label={[row.title, `#${String(row.number)}`, row.state]
              .filter((said) => said !== undefined)
              .join(", ")}
            columns
            data-composer-top-line=""
            onClick={(event: MouseEvent<HTMLElement>) => {
              onOpen(row, event.currentTarget);
            }}
            onKeyDown={pressKeys}
            pressable
            render={<div />}
            role="button"
            tabIndex={0}
          >
            <span className="col-start-1 row-start-1 flex h-5 items-center justify-center self-start">
              <ChangeGlyph className={MARK_INK[waitingTone(row)]} />
            </span>
            <span className="col-start-2 col-end-4 row-start-1 flex min-w-0 items-center gap-3 max-sm:flex-col max-sm:items-stretch max-sm:gap-0">
              <Text className="min-w-0 flex-1" truncate variant="heading">
                {row.title}
              </Text>
              <Text className="shrink-0" variant="meta">
                <StandingFacts facts="" row={row} />
              </Text>
            </span>
            <span className="col-start-4 row-start-1 flex justify-center self-center">
              <ChevronRightIcon
                aria-hidden="true"
                className="size-4 text-muted-foreground"
                strokeWidth={1.5}
              />
            </span>
          </Row>
        </li>
      ))}
    </ul>
  );
}

/**
 * The strip's lines: a grid of the strip's own columns (`subgrid`), each line's ground 8 px past
 * its cells, 2 px between lines.
 */
const LINES =
  "col-span-full my-0 -mx-2 grid list-none grid-cols-subgrid gap-y-0.5 p-0 [--row-pad-x:--spacing(2)] [--row-pad-y:--spacing(1.5)]";

/** The phone's sheet: the lines' columns without the Mate's face, on the sheet's padding. */
const SHEET_LINES =
  "grid grid-cols-[16px_minmax(0,1fr)_auto_16px] gap-x-3 [&_[data-slot=row]]:py-2";

/**
 * The strip on the composer's top: the Mate in a 28 px column, its words, its presses, and the
 * press that puts it away; a heading's rows stand under its words, on their edge.
 */
const STRIP =
  "grid grid-cols-[28px_minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-1 border-rule border-b pt-3 pe-2.5 pb-2.5 ps-4";
/** Several changes: the head's line and the changes' lines in one grid, the close's column last. */
const STRIP_LINES =
  "grid grid-cols-[28px_minmax(0,1fr)_auto_24px] items-center gap-x-3 border-rule border-b pt-3 pe-2.5 pb-2 ps-4 max-sm:pb-2.5";

const stopRefusals: Readonly<Record<string, string>> = {
  revision_moved: "The draft changed before it could be stopped.",
  build_not_found: "That work is no longer available to stop.",
  not_your_change: "Only the draft's author can stop it.",
  not_author_or_admin: "You cannot stop this work.",
};

/** A question or approval takes the composer's top. The same rows stay available in the header. */
export function useZeropsNextStepStrip(
  threadRef: ScopedThreadRef | null,
  pending: { readonly question: boolean; readonly approval: boolean },
  standing: ReturnType<typeof useZeropsMateStanding>,
  start: {
    readonly pendingAsk: OrchestrationThreadShell["pendingAsk"];
    readonly ask: StartAskPlace | undefined;
    readonly mayAnswer: boolean;
    readonly lease: CheckoutLease | undefined;
    readonly clock: (iso: string) => string;
  },
  watching: boolean,
): ReactNode {
  const mates = useZeropsMateDirectory();
  const at = threadRef === null ? undefined : zeropsMateAt(mates, threadRef.environmentId);
  const mate = at?.kind === "mate" ? at.mate : undefined;
  const { groupId, orgId, rows: standingRows, hqLive, changes, detail } = standing;
  const openReview = useOpenReview();
  const operations = useAccountOperationsOptional();
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  const boxesInView = useAskCardsInView(
    groupId === undefined
      ? []
      : standingRows.map(({ repository, number }) => changeCardId({ groupId, repository, number })),
  );
  // A change whose box is in view is reviewed there: its row gives way, unless it offers what the
  // box doesn't (a build to stop, the Mate to ask).
  const rows =
    watching || groupId === undefined
      ? standingRows
      : standingRows.filter(
          (row) =>
            !boxesInView.has(
              changeCardId({ groupId, repository: row.repository, number: row.number }),
            ) ||
            row.busy ||
            row.stop !== undefined ||
            row.askMate !== undefined,
        );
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
          choice={choices?.shape === "one" ? choices.rows[0]?.title : undefined}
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
    const lease = start.lease;
    const origin = lease?.repo === undefined ? null : repoOfUrl(lease.repo);
    if (lease?.start !== undefined && origin !== null && origin.appId === groupId) {
      const repo = origin.repo;
      const hasChange = detail?.some((row) => row.repo === repo && row.branch === lease.branch);
      const from = mateStartingFrom(
        lease.start,
        hasChange,
        (pin) => {
          const number = typeof pin === "number" ? pin : pin.number;
          const current = changes?.find((row) => row.repo === repo && row.number === number);
          const found = detail?.find((row) => row.repo === repo && row.number === number);
          if (typeof pin === "number") return found ?? current;
          const latest = current?.acceptedVersion ?? found?.acceptedVersion;
          const version =
            latest?.number === pin.version
              ? latest
              : found?.versions?.find((version) => version.number === pin.version);
          return version ?? found ?? current;
        },
        start.clock,
      );
      if (from !== undefined)
        return <ZeropsStartStrip shape={mate.shape} step={from} tint={mate.tint} />;
    }
  }
  if (
    threadRef === null ||
    mate === undefined ||
    groupId === undefined ||
    (!watching && (pending.question || pending.approval))
  )
    return null;

  const strip = mateStandingStrip(rows, mate.name);
  if (strip === undefined) return null;
  const threadKey = scopedThreadKey(threadRef);
  const key = JSON.stringify([
    groupId,
    rows.map((row) => [
      row.repository,
      row.number,
      row.phraseKey,
      row.asks,
      row.button,
      ...(row.askMate === undefined ? [] : [row.askMate.expectedVersion]),
    ]),
  ]);
  if (dismissedComposerReview(threadKey) === key) return null;

  const target = (row: MateStandingLine) => ({
    kind: "change" as const,
    groupId,
    repository: row.repository,
    number: row.number,
  });
  const link = (row: MateStandingLine) => ({
    appId: groupId,
    repo: row.repository,
    number: row.number,
  });
  const sendPress = async (
    write: Extract<ZeropsWrite, { kind: "stop-preview-build" | "ask-mate" }>,
    title: string,
    refusals?: Readonly<Record<string, string>>,
  ) => {
    if (operations === null || orgId === null) return;
    try {
      const { progress, evidence } = await operations.submit({ ...write, orgId });
      const words =
        progress.stage === "refused" && progress.code !== undefined
          ? refusals?.[progress.code]
          : undefined;
      const trouble = words ?? writeTrouble(progress, evidence);
      if (trouble !== null) toastManager.add({ type: "error", title, description: trouble });
    } catch {
      toastManager.add({ type: "error", title });
    }
  };
  return (
    <ZeropsNextStepStrip
      key={threadKey}
      onDismiss={() => {
        dismissComposerReview(threadKey, key);
        redraw();
      }}
      onOpen={(row, from, base) =>
        openReview({ ...target(row), number: base ?? row.number }, { from })
      }
      onReviewAll={(queue, from) => {
        const [first] = queue;
        if (first !== undefined) openReview(target(first), { from, queue: queue.map(target) });
      }}
      onStop={
        operations === null || orgId === null || !hqLive
          ? undefined
          : async (row) => {
              if (row.stop === undefined) return;
              await sendPress(
                { kind: "stop-preview-build", link: link(row), ...row.stop },
                "Could not stop",
                stopRefusals,
              );
            }
      }
      onAskMate={
        operations === null || orgId === null
          ? undefined
          : async (row) => {
              if (row.askMate === undefined) return;
              await sendPress(
                { kind: "ask-mate", link: link(row), expectedVersion: row.askMate.expectedVersion },
                `Could not ask ${mate.name}`,
              );
            }
      }
      onNotNow={
        operations === null || orgId === null || !hqLive
          ? undefined
          : async (row, retryOf) => {
              if (row.waitingVersion === undefined) return undefined;
              try {
                const { requestId, progress } =
                  retryOf === undefined
                    ? await operations.submit({
                        kind: "stop-automatic-merge",
                        orgId,
                        link: link(row),
                        expectedVersion: row.waitingVersion,
                      })
                    : await operations.askAgain(retryOf).then(() => ({
                        requestId: retryOf,
                        progress: operations.readProgress(retryOf),
                      }));
                const receipt = changeReviewReceipt(progress);
                if (receipt.kind === "read" || receipt.kind === "pending") return undefined;
                toastManager.add({
                  type: "error",
                  title: "Could not stop the automatic merge",
                  description:
                    receipt.kind === "moved"
                      ? "The version changed. Review the change again."
                      : (receipt.reason ?? "HQ did not confirm the request."),
                });
                return receipt.kind === "retry" ? requestId : undefined;
              } catch {
                toastManager.add({ type: "error", title: "HQ did not confirm the request" });
                return retryOf;
              }
            }
      }
      shape={mate.shape}
      strip={strip}
      tint={mate.tint}
    />
  );
}
