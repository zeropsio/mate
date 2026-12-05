import {
  mateStandingStrip,
  waitingTone,
  type MateStandingLine,
  type MateStandingStrip,
  type WaitingTone,
} from "./SidebarProjectReview.logic";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import {
  changeReviewReceipt,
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
import { ChevronRightIcon, ChevronUpIcon, XIcon } from "lucide-react";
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
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { toastManager } from "~/lib/toasts";
import { useAccountOperationsOptional } from "~/zerops/accountOperations";
import { dismissComposerReview, dismissedComposerReview } from "~/zerops/composerReviewDismissal";
import { useOpenReview } from "~/zerops/review";
import { REVIEW_ALL_LABEL } from "~/zerops/reviewQueue.logic";
import type { useZeropsMateStanding } from "~/components/zerops/SidebarProjectReview.logic";
import { useZeropsMateDirectory } from "~/zerops/useZeropsMates";
import { useStopPreviewBuild } from "~/zerops/useStopPreviewBuild";
import { zeropsMateAt } from "~/zerops/mateIdentities";
import { writeTrouble } from "~/zerops/zeropsWrite";
import { changeCardId, showAskInConversation, useAskCardsInView } from "../ask/askReveal";
import { startAskRows, type StartAskPlace } from "../ask/startAsk.logic";
import { ChangeGlyph } from "./board/ChangeGlyph";
import { PressWithSentence, StopPreviewBuildPress } from "./PressWithSentence";
import { MateFace } from "./primitives";
import { ChangeStatusLine } from "./system/ChangeStatusLine";

type OpenLine = (line: MateStandingLine, from: HTMLElement) => void;
type AskMate = (row: MateStandingLine) => Promise<void>;
/**
 * A line's trailing words: its number and where it stands, then the reader's move. In a strip
 * narrower than 32rem (a column beside an open panel) the number and the state drop first, so the
 * title keeps its room and the move stays.
 */
function StandingRowWords({ row }: { readonly row: MateStandingLine }) {
  return (
    <>
      <span className="@max-lg:hidden">
        <span className="tabular-nums">#{row.number}</span>
        {row.state === undefined ? null : (
          <>
            {" · "}
            <span className={row.tone === "attention" ? "text-status-attention-text" : undefined}>
              {row.state}
            </span>
          </>
        )}
        {row.move === undefined ? null : " · "}
      </span>
      {row.move}
    </>
  );
}

/**
 * The Review pill's track, a stop's changes: each change two lines, the row itself the press — its
 * mark in the ink of what it says (`waitingTone`), its title, its number and where it stands.
 */
export function StandingRows({
  rows,
  onOpen,
}: {
  readonly rows: ReadonlyArray<MateStandingLine>;
  readonly onOpen: OpenLine;
}) {
  return (
    <ul className={ROWS}>
      {rows.map((row) => {
        return (
          <li
            className="col-span-full grid grid-cols-subgrid"
            key={JSON.stringify([row.repository, row.number])}
          >
            <Row
              aria-label={rowName(row)}
              columns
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
              <span className="col-start-2 row-start-1 grid min-w-0">
                <Text truncate variant="heading">
                  {row.title}
                </Text>
                <Text className="flex min-w-0" render={<span />} variant="remark">
                  <span className="max-w-full shrink-0 truncate">
                    <StandingRowWords row={row} />
                  </span>
                </Text>
              </span>
              <span className="col-start-3 row-start-1 flex justify-center self-center">
                {CHEVRON}
              </span>
            </Row>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * A stop's rows: the mark's column, the words, the chevron's, each edge column 8 px wider for the
 * row's own padding, so a row's ground stands 8 px past its mark and its chevron.
 */
const ROWS =
  "my-0 -mx-2 grid list-none grid-cols-[24px_minmax(0,1fr)_24px] gap-x-3 gap-y-0.5 p-0 [--row-pad-x:--spacing(2)] [--row-pad-y:--spacing(1.5)]";

function StandingPressButton({
  label,
  sentence,
  send,
}: {
  readonly label: string;
  readonly sentence?: string | undefined;
  readonly send: (() => Promise<void>) | undefined;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <PressWithSentence
      disabled={busy || send === undefined}
      label={label}
      onClick={() => {
        if (send === undefined) return;
        setBusy(true);
        void send().finally(() => setBusy(false));
      }}
      sentence={sentence}
      size="xs"
      variant="secondary"
    />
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
 * draws it: its Mate, its numbered title over its status, and its press. The heading
 * says how many wait for the reader (`waitingHead`). Several rows have one press that reviews them,
 * and listed one pressable line each (`StandingLines`); on a phone the head stands alone and its
 * chevron opens the lines as a sheet, whose head also puts the strip away.
 */
/** No change's box is in view. */
const NONE_IN_VIEW = () => false;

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
  inView = NONE_IN_VIEW,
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
  /** A change whose box is in view in the conversation: its line, or the one change's strip, lit. */
  readonly inView?: ((row: MateStandingLine) => boolean) | undefined;
}) {
  const asking = strip.asking.length > 0;
  const { askMate, button, heading, lead, viewBase } = strip;
  const stop = lead.status.stop;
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
  if (heading === undefined || strip.lines.length === 0)
    return (
      <section
        aria-label={strip.title}
        className={STRIP}
        data-composer-top="review"
        data-in-view={inView(lead) ? "" : undefined}
      >
        <MateFace shape={shape} size={24} state={asking ? "needs" : "idle"} tint={tint} />
        <div className="min-w-0">
          {heading === undefined ? null : (
            <Text render={<p />} variant="remark">
              {heading.words}
            </Text>
          )}
          <Text render={<p />} truncate variant="heading">
            {lead.title}{" "}
            <span className="font-normal text-muted-foreground tabular-nums">#{lead.number}</span>
          </Text>
          <Text render={<p />} variant="remark">
            <ChangeStatusLine status={lead.status} />
          </Text>
        </div>
        <div className="flex items-center gap-1.5">
          {askMate === undefined ? null : (
            <StandingPressButton
              key={JSON.stringify([lead.repository, lead.number, askMate.expectedVersion])}
              label={askMate.label}
              sentence={askMate.sentence}
              send={onAskMate === undefined ? undefined : () => onAskMate(lead)}
            />
          )}
          {button === "Stop" && stop !== undefined ? (
            <StopPreviewBuildPress
              key={stop.buildId}
              send={onStop === undefined ? undefined : () => onStop(lead)}
            />
          ) : button === "Not now" ? (
            <NotNowButton
              key={JSON.stringify([lead.repository, lead.number, lead.waitingVersion])}
              send={onNotNow === undefined ? undefined : (retryOf) => onNotNow(lead, retryOf)}
            />
          ) : button === undefined ? null : (
            <PressWithSentence
              label={viewBase?.label ?? button}
              onClick={(event) => {
                onOpen(lead, event.currentTarget, viewBase?.number);
              }}
              sentence={strip.sentence}
              size="sm"
              variant={button === "Review" && lead.status.kind === "asks" ? "primary" : "secondary"}
            />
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
        <StandingLines inView={inView} onOpen={onOpen} rows={lines} />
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

/** A row's name to a screen reader: its title, number and where it stands. */
function rowName(row: MateStandingLine): string {
  return [row.title, `#${String(row.number)}`, row.state]
    .filter((said) => said !== undefined)
    .join(", ");
}

/** The end of a row that is itself the press: a quiet chevron. */
const CHEVRON = (
  <ChevronRightIcon aria-hidden="true" className="size-4 text-muted-foreground" strokeWidth={1.5} />
);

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
  inView,
}: {
  readonly rows: ReadonlyArray<MateStandingLine>;
  readonly onOpen: OpenLine;
  /** Its box is in view in the conversation: the line stands on the picked ground. */
  readonly inView?: ((row: MateStandingLine) => boolean) | undefined;
}) {
  return (
    <ul className={LINES}>
      {rows.map((row) => (
        <li
          className="col-span-full grid grid-cols-subgrid"
          key={JSON.stringify([row.repository, row.number])}
        >
          <Row
            aria-label={rowName(row)}
            columns
            picked={inView?.(row) === true}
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
              {/* Never cut below about twelve characters: the trailing words give way first. */}
              <Text className="min-w-24 flex-1" truncate variant="heading">
                {row.title}
              </Text>
              <Text className="shrink-0" variant="meta">
                <StandingRowWords row={row} />
              </Text>
            </span>
            <span className="col-start-4 row-start-1 flex justify-center self-center">
              {CHEVRON}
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
 * press that puts it away; a heading's rows stand under its words, on their edge. One change's
 * strip stands on the picked ground while its box is in view, as a line of several does.
 */
const STRIP =
  "grid grid-cols-[28px_minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-1 border-rule border-b pt-3 pe-2.5 pb-2.5 ps-4 transition-colors duration-200 ease-out-strong data-in-view:bg-item-picked motion-reduce:transition-none";
/**
 * Several changes: the head's line and the changes' lines in one grid, the close's column last; its
 * own width decides what a line's trailing words keep (`StandingRowWords`).
 */
const STRIP_LINES =
  "@container grid grid-cols-[28px_minmax(0,1fr)_auto_24px] items-center gap-x-3 border-rule border-b pt-3 pe-2.5 pb-2 ps-4 max-sm:pb-2.5";

/**
 * The changes waiting for review, nearest the editor in the composer's top (`composerTop`): there
 * under any ask until the person puts it away, each change's line lit while its box is in view.
 */
export function useZeropsNextStepStrip(
  threadRef: ScopedThreadRef | null,
  standing: ReturnType<typeof useZeropsMateStanding>,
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
  const { groupId, orgId, rows: standingRows, hqLive, changes, detail } = standing;
  const openReview = useOpenReview();
  const operations = useAccountOperationsOptional();
  const stop = useStopPreviewBuild();
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  const boxesInView = useAskCardsInView(
    groupId === undefined
      ? []
      : standingRows.map(({ repository, number }) => changeCardId({ groupId, repository, number })),
  );
  const inView = (row: MateStandingLine) =>
    groupId !== undefined &&
    boxesInView.has(changeCardId({ groupId, repository: row.repository, number: row.number }));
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
  if (threadRef === null || mate === undefined || groupId === undefined) return null;

  const strip = mateStandingStrip(standingRows, mate.name);
  if (strip === undefined) return null;
  const threadKey = scopedThreadKey(threadRef);
  const key = JSON.stringify([
    groupId,
    standingRows.map((row) => [
      row.repository,
      row.number,
      row.step.cell,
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
        stop === undefined
          ? undefined
          : async (row) => {
              if (row.status.stop !== undefined) await stop(link(row), row.status.stop);
            }
      }
      onAskMate={
        operations === null || orgId === null
          ? undefined
          : async (row) => {
              if (row.askMate === undefined) return;
              const title = `Could not ask ${mate.name}`;
              try {
                const { progress, evidence } = await operations.submit({
                  kind: "ask-mate",
                  orgId,
                  link: link(row),
                  expectedVersion: row.askMate.expectedVersion,
                });
                const trouble = writeTrouble(progress, evidence);
                if (trouble !== null)
                  toastManager.add({ type: "error", title, description: trouble });
              } catch {
                toastManager.add({ type: "error", title });
              }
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
      inView={inView}
      shape={mate.shape}
      strip={strip}
      tint={mate.tint}
    />
  );
}
