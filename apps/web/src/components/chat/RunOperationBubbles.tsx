import { designLookOf, designLookWords } from "@t3tools/client-runtime/zerops/designLooks";
import { countWords } from "@t3tools/shared/listWords";
import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import {
  browserCheckCaption,
  browserChecks,
  browserPageWords,
  operationLineWords,
  type ZeropsOperation,
} from "@t3tools/client-runtime/zerops/model";
import { ActivityIcon, AppWindowIcon } from "lucide-react";
import { type ReactNode, use, useLayoutEffect, useMemo, useRef, useState } from "react";
import { prefersReducedMotion } from "~/lib/reducedMotion";
import { Spinner } from "../ui/spinner";
import { ElapsedSince } from "./ConversationRows";
import { cn } from "~/lib/utils";
import { Text } from "../ui/text";
import { useMateBrowserCallFrames } from "../../zerops/browserStreamLinks";
import { frameImageSrc } from "@t3tools/client-runtime/zerops/browserStream";
import { Bubble, ROW, rises } from "./RunBubble";
import { DidMark, type Failure, FailedMark, RunsNow, StepMark } from "./RunMarks";
import { RunShimmer } from "./RunShimmer";
import { DisclosureButton, Headline, OutputBlock, useDisclosure } from "./RunDisclosure";
import { CallRow } from "./RunCallRow";
import { KindGlyph, readsPipeline, ZeropsOperationCard } from "../zerops/ZeropsOperationCard";
import {
  devServerUrlFor,
  useOperationCard,
  type OperationCardRegions,
} from "../zerops/operation/useOperationCard";
import { standInOf } from "@t3tools/client-runtime/zerops/serviceMap";
import { useZeropsMateCopies, useZeropsTopology } from "../../zerops/useZeropsFeeds";
import { BrowserStrip, BrowserTakes } from "./BrowserStrip";
import {
  checksVerdict,
  formatWorkDuration,
  operationUnreturnedWords,
  type BrowserStripModel,
  incidentToneNow,
  servicesWithStandIns,
  type IncidentModel,
} from "./conversation.logic";
import { useRunsPast } from "./useRunsPast";
import { versionNameLabel } from "@t3tools/client-runtime/zerops/versionName";
import { ImportDetail } from "./ImportDetail";
import { useStandupReading } from "../../zerops/activity/useStandupReading";
import {
  detailLines,
  batchProgressWord,
  liveOperationStep,
  observedLinesOf,
  showsCardInSlot,
} from "./operationBar.logic";
import { standupLine, type StandupLineModel } from "./standupBar.logic";
import { opensOnto } from "./opens.logic";
import { StandupDetail } from "./StandupDetail";
import { TimelineRowActivityCtx, TimelineRowCtx } from "./timelineContext";
import { NO_RESULT, operationTime, STILL_RUNNING } from "./runStepTime";
import {
  ChatLineContext,
  ChatShownContext,
  InSlotContext,
  SlotStandsOpenContext,
  useCarried,
} from "./runCardContext";
import { StepRunsNow } from "./StepRunsNow";
import { operationWaitsOnPlatform } from "./stepRunsNow.logic";
import { RealName } from "~/components/ui/real-name";

/** An operation whose call returned while it runs on: the band under the chat draws it. */
function runsOnInBand(operation: ZeropsOperation): boolean {
  return (
    operation.phase === "running" &&
    operation.returnedAt !== undefined &&
    operation.openedAt === undefined
  );
}

// ---------------------------------------------------------------------------
// The platform's work
// ---------------------------------------------------------------------------

/** A deploy's pipeline and build log, whole: the card, under what opened it. */
export function OperationDetail({
  operation,
  environmentId,
  threadRef,
  turnRuns,
  regions,
}: {
  readonly operation: ZeropsOperation;
  readonly environmentId: EnvironmentId | null;
  readonly threadRef: ScopedThreadRef | null;
  /** Its turn runs: a stand-up's builds that ran on are read as they stand. */
  readonly turnRuns: boolean;
  /** What its line already read of the platform: the card draws it, never reading it twice. */
  readonly regions?: OperationCardRegions;
}) {
  if (operation.kind === "standup") {
    return (
      <StandupDetail environmentId={environmentId} operation={operation} turnRuns={turnRuns} />
    );
  }
  if (operation.kind === "import") {
    return <ImportDetail environmentId={environmentId} operation={operation} />;
  }
  if (regions !== undefined) {
    return (
      <ZeropsOperationCard headless operation={operation} threadRef={threadRef} {...regions} />
    );
  }
  return (
    <ZeropsOperationDetail
      environmentId={environmentId}
      operation={operation}
      threadRef={threadRef}
    />
  );
}

function ZeropsOperationDetail({
  operation,
  environmentId,
  threadRef,
}: {
  readonly operation: ZeropsOperation;
  readonly environmentId: EnvironmentId | null;
  readonly threadRef: ScopedThreadRef | null;
}) {
  // The whole log's dialog is the line's: one opened in the live slot stays open as it lands.
  const regions = useOperationCard(
    operation,
    environmentId,
    useCarried("log", () => false),
    true,
    threadRef?.threadId ?? null,
  );
  return <ZeropsOperationCard headless operation={operation} threadRef={threadRef} {...regions} />;
}

/**
 * A platform operation as its bubble — a deploy, a subdomain, a restart:
 * what it did in a sentence, the step it is on while it runs, and its time;
 * while it runs, what the Mate waits on beside its face (the row under the
 * chat has its clock). Its card — the pipeline, the build log — opens under it.
 */
/** Whether the turn an operation ran in still runs: what it started may still be read live. */
function useTurnRuns(operation: ZeropsOperation): boolean {
  const activity = use(TimelineRowActivityCtx);
  return activity.isWorking && activity.latestTurnId === operation.turnId;
}

/** A stand-up's row: it opens to its services' lines only when there are any. */
export function StandupBubble({
  operation,
  undone,
}: {
  readonly operation: ZeropsOperation;
  readonly undone: boolean;
}) {
  const ctx = use(TimelineRowCtx);
  const reading = useStandupReading(
    operation,
    ctx.activeThreadEnvironmentId,
    useTurnRuns(operation),
  );
  return (
    <OperationBubble
      inBand={operation.phase !== "running" && reading !== null && reading.building > 0}
      lines={detailLines(operation, reading?.rows.length ?? null)}
      operation={operation}
      standing={reading === null || reading.rows.length === 0 ? undefined : standupLine(reading)}
      undone={undone}
    />
  );
}

/** What an operation's line takes: the operation, how it ended, how much it opens to. */
interface OperationLineProps {
  readonly operation: ZeropsOperation;
  /** It failed, and a later one on the same service went through: quiet (K9). */
  readonly undone?: boolean;
  /**
   * Its call never returned: what was asked, never "Running" — "stale" while
   * the run goes on, "closed" ("No result") once it is over.
   */
  readonly noResult?: "stale" | "closed" | undefined;
  /** A stand-up whose call returned while builds of it run on: the band draws them. */
  readonly inBand?: boolean;
  /** How much it opens to: its services' lines, its card's parts (`detailLines`). */
  readonly lines?: number;
  /**
   * A stand-up's own reading while its call runs: what its services do and how many are up
   * (`standupLine`), the same reading the row under the card draws once its call returned. None
   * for any other operation, or before any service is read.
   */
  readonly standing?: StandupLineModel | undefined;
}

/**
 * An operation's line. In the live slot, a deploy — the one kind whose card
 * draws a pipeline and a build log — reads the platform there, from its start
 * to its plop: its words follow its pipeline's step, and the newest running one stands
 * open on its card (the pipeline's steps, the build's newest lines, the way to
 * the whole log) once the store has read any of it (pass 36: "the running
 * builds, their logs ... seem to be completely gone"). A batch deploy is one
 * line like any call: its words how many are out, its card the service the
 * platform says is building.
 */
export function OperationBubble(props: OperationLineProps) {
  const inSlot = use(InSlotContext);
  if (!inSlot || props.noResult !== undefined || props.operation.kind !== "deploy") {
    return <OperationLine {...props} regions={null} />;
  }
  return <WatchedOperationBubble {...props} />;
}

/** An operation in the live slot, with what its card reads of the platform. */
function WatchedOperationBubble(props: OperationLineProps) {
  const ctx = use(TimelineRowCtx);
  const line = use(ChatLineContext);
  const standsOpen = use(SlotStandsOpenContext);
  // The whole log's dialog is the line's: one opened here stays open as it
  // lands. A line that stands closed reads no build log.
  const regions = useOperationCard(
    props.operation,
    ctx.activeThreadEnvironmentId,
    useCarried("log", () => false),
    line !== null && line === standsOpen,
    ctx.threadRef?.threadId ?? null,
  );
  return <OperationLine {...props} regions={regions} />;
}

/**
 * A line's words with the service they name in the mono face and in ink, down a grey log: a
 * hostname is a real thing's own name, never a label (`RealName`). Only where it stands as a word of its own.
 */
function ServiceNamed({
  words,
  name,
}: {
  readonly words: string;
  readonly name: string | undefined;
}) {
  const at = name === undefined || name === "" ? -1 : words.indexOf(name);
  if (name === undefined || at === -1) return words;
  const end = at + name.length;
  const inWord = /[\w-]/u;
  if ((at > 0 && inWord.test(words[at - 1]!)) || (end < words.length && inWord.test(words[end]!)))
    return words;
  return (
    <>
      {words.slice(0, at)}
      <span className="text-foreground">
        <RealName>{name}</RealName>
      </span>
      {words.slice(end)}
    </>
  );
}

function OperationLine({
  operation,
  undone = false,
  noResult,
  inBand: buildsRunOn,
  lines: given,
  standing,
  regions,
}: OperationLineProps & {
  /** What its card read of the platform: null where nothing reads it here. */
  readonly regions: OperationCardRegions | null;
}) {
  const observed = observedLinesOf(regions?.observed);
  const inSlot = use(InSlotContext);
  const line = use(ChatLineContext);
  const standsOpen = use(SlotStandsOpenContext);
  const ctx = use(TimelineRowCtx);
  const turnRuns = useTurnRuns(operation);
  // Its call returned while it runs on: the band under the chat draws it from then, so its line
  // shuts, lands closed and opens onto nothing until it ends.
  const inBand = turnRuns && (buildsRunOn ?? runsOnInBand(operation));
  // A dev server's card draws the way to its address, where the topology knows it.
  const topology = useZeropsTopology(ctx.activeThreadEnvironmentId);
  const devServerUrl = devServerUrlFor(operation, topology);
  const lines = inBand ? 0 : (given ?? detailLines(operation, null, observed, devServerUrl));
  // In the slot the newest running deploy stands open on what its card read, and lands so. A
  // stand-up stands open on its services the same way: each one's state is its progress, and a
  // closed line said nothing of it for the minutes its builds take.
  const disclosure = useDisclosure(
    inSlot &&
      line !== null &&
      line === standsOpen &&
      (operation.kind === "standup" ? lines > 0 : showsCardInSlot(observed)),
    "open",
    true,
    inBand,
  );
  const failed = operation.phase === "failed";
  const failure: Failure | null = !failed ? null : undone ? "undone" : "broken";
  const running = noResult === undefined && operation.phase === "running";
  // Live in the slot, the step it is on. A batch's rows carry each service's state: its line says
  // how many are out, and its words' sweep is its one running mark.
  const batch = operation.kind === "deploy" && operation.batch === true;
  const live =
    running && inSlot
      ? {
          word: batch
            ? batchProgressWord(regions?.observed?.services)
            : standing !== undefined
              ? standing.figure === null
                ? standing.words
                : `${standing.words} · ${standing.figure}`
              : liveOperationStep(operation, regions?.observed?.pipeline),
        }
      : null;
  // While its turn runs, the band says which services of a stand-up still build, and drops them as
  // they come up: said on its line too, they were said twice, and stood there once they were up.
  const told =
    operation.kind === "standup" && turnRuns
      ? { ...operation, steps: operation.steps.filter((step) => step.state !== "running") }
      : operation;
  const words =
    noResult === undefined
      ? ((running ? operation.liveCallTitle : undefined) ?? operationLineWords(told))
      : operationUnreturnedWords(operation);
  // A deploy's steps are its progress, under its name: the line holds its
  // name and its time alone — no step word, no reason (the owner,
  // 2026-10-05: "it should be steps, but they should be visible").
  const stepped = noResult === undefined && readsPipeline(operation);
  const reason =
    failed && !stepped ? (operation.explanation?.reason ?? operation.closing ?? null) : null;
  // A refused call's reason is the refusal's sentence a person reads (`plainSentenceOf`), said on
  // its line; every other reason is the tool's own output, whole behind the line's press.
  const spoken = reason !== null && operation.kind === "error" && !operation.explanation?.reason;
  const printed = spoken ? null : reason;
  const detail = spoken
    ? reason
    : operation.kind === "deploy" && !stepped
      ? (versionNameLabel(operation.version?.name) ?? null)
      : null;
  // Its reason cut short on its one line is a way to the whole of it.
  // Opened, it stands whole in place, wrapped: no longer cut, still the
  // way back to its one line.
  const [cut, watchDetail] = useRunsPast(false, true);
  const reasonCut = printed !== null || (spoken && (cut || disclosure.open));
  // Nothing to add: no chevron, and it does not press.
  const opens = opensOnto({ control: "operation", lines, reasonCut });
  const head = (
    <Headline
      now={running ? <RunsNow since={operation.openedAt ?? operation.anchorAt} /> : null}
      opens={opens}
      time={
        noResult === undefined ? operationTime(operation) : noResult === "closed" ? NO_RESULT : null
      }
      timeTone={failure === "broken" ? "failed" : "muted"}
    >
      <span className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-0.5">
        {/* A deploy's running step pulses: its name stands still. */}
        <RunShimmer sweeps={live !== null && !stepped}>
          <ServiceNamed name={operation.target?.hostname} words={words} />
        </RunShimmer>
        {stepped || live === null || live.word === null ? null : (
          <span className="text-muted-foreground">{live.word}</span>
        )}
        {detail === null ? null : spoken ? (
          <Text
            ref={watchDetail}
            className="min-w-0"
            render={<span />}
            truncate={!disclosure.open}
            variant="remark"
          >
            {detail}
          </Text>
        ) : (
          <span className="min-w-0 truncate font-mono text-muted-foreground">{detail}</span>
        )}
      </span>
    </Headline>
  );
  return (
    <CallRow
      failure={failure}
      kind={`operation:${operation.kind}`}
      mark={
        failure === null ? (
          <StepMark did={<KindGlyph kind={operation.kind} />} running={running && inSlot} />
        ) : (
          <FailedMark failure={failure} />
        )
      }
    >
      {opens ? (
        <DisclosureButton
          label={`${words}. ${disclosure.open ? "Hide" : "Show"} it`}
          onToggle={disclosure.toggle}
          open={disclosure.open}
        >
          {head}
        </DisclosureButton>
      ) : (
        <div>{head}</div>
      )}
      {running && inSlot && operationWaitsOnPlatform(operation.kind) ? (
        <StepRunsNow since={operation.openedAt ?? operation.anchorAt} />
      ) : null}
      {opens && disclosure.open ? (
        <div
          className={cn(
            "pt-2",
            // Only an open the person made moves; a carried or a landing one is simply there.
            rises(disclosure.made),
          )}
          data-chat-detail
          data-chat-detail-rises={disclosure.made ? "" : undefined}
        >
          {printed === null ? null : <OutputBlock part="reason" text={printed} />}
          {lines !== 0 ? (
            <OperationDetail
              environmentId={ctx.activeThreadEnvironmentId}
              operation={operation}
              threadRef={ctx.threadRef}
              turnRuns={turnRuns}
              {...(regions === null ? {} : { regions })}
            />
          ) : null}
        </div>
      ) : null}
    </CallRow>
  );
}

/**
 * Checks that all looked at the Mate's own designs, said as screens: "Looking at Home", "Looked at
 * 3 screens"; null where any looked at another page.
 */
function designChecksWords(
  checks: ReadonlyArray<{ readonly subject: string }>,
  running: boolean,
): string | null {
  const looks = checks.map((check) => designLookOf(check.subject));
  if (looks.length === 0 || looks.some((look) => look === null)) return null;
  const seen = looks.flatMap((look) => (look === null ? [] : [look]));
  if (running) return `Looking at ${designLookWords(seen.at(-1)!)}`;
  const screens = new Set(seen.map((look) => `${look.design}\u0000${look.screen ?? ""}`));
  // One screen by its name, several by their count.
  if (screens.size > 1) return `Looked at ${countWords(screens.size, "screen")}`;
  return `Looked at ${designLookWords(seen[0]!)}`;
}

/** The host a check's address names, its port included: what tells two sites' pages apart. */
function checkHost(subject: string): string {
  return subject.replace(/^[a-z][a-z0-9+.-]*:\/\//iu, "").split(/[/?#]/u)[0] ?? subject;
}

/**
 * The pages it checked in the browser, as their row of the chat from the
 * first check's start: what it checks, and each take in its device's shape
 * as it comes back — the one it is taking now a live frame of the page, in
 * the frame its picture will stand in, so the row never changes height when
 * the picture comes. The stage with every take opens under it.
 */
export function ChecksBubble({
  strip: recorded,
  slotKeys,
  undone = false,
}: {
  readonly strip: BrowserStripModel;
  /** Its failed pages stand quiet: its run is at work or ended well (K9, `recoveredFailures`). */
  readonly undone?: boolean;
  /**
   * In the working row, the item each check stands for, in order: the checks running there at
   * once are one row, their takes side by side, each with its page and its clock under it,
   * wrapping only where they do not fit — a row each, three checks took the card's height from
   * its log (2026-12-15).
   */
  readonly slotKeys?: ReadonlyArray<string>;
}) {
  const ctx = use(TimelineRowCtx);
  // By what they call, not by the list: the working row draws its checks anew on every draw.
  const callKey = recorded.checks.map((check) => check.callIds.join(" ")).join("\n");
  const calls = useMemo(
    () => callKey.split("\n").map((ids) => (ids === "" || ids.includes(" ") ? null : ids)),
    [callKey],
  );
  const activity = use(TimelineRowActivityCtx);
  const frames = useMateBrowserCallFrames(
    ctx.activeThreadEnvironmentId,
    ctx.threadRef?.threadId ?? null,
    calls,
    activity.isWorking,
  );
  const strip = useMemo(
    () => ({
      ...recorded,
      checks: recorded.checks.map((check, index): ZeropsOperation => {
        const read = frames[index];
        if (read === undefined || read.kind === "unknown") return check;
        const { screenshot: _recorded, ...withoutPicture } = check;
        return read.frame === null
          ? withoutPicture
          : {
              ...check,
              screenshot: {
                src: frameImageSrc(read.frame),
                width: read.frame.width,
                height: read.frame.height,
              },
            };
      }),
    }),
    [recorded, frames],
  );
  const disclosure = useDisclosure();
  const latest = strip.checks.at(-1)!;
  const running = latest.phase === "running";
  // Two pages of one host by name, as one is; more by their count, and so
  // are pages of two hosts, whose paths do not say which is which ("/" on
  // another port is not the app's front page).
  const captions = strip.checks.map(browserCheckCaption);
  const checks = browserChecks(strip.checks);
  const pages = [...new Set(captions)];
  const hosts = new Set(strip.checks.map((check) => checkHost(check.subject)));
  // As the now line said it while it ran: "Checking /status in the browser"; a look at one of the
  // Mate's own designs as the screen it is, "Looking at Home".
  const designWords = designChecksWords(strip.checks, running);
  const words =
    designWords ??
    (running ? latest.liveCallTitle : undefined) ??
    `${
      running
        ? `Checking ${browserPageWords(captions.at(-1)!)}`
        : strip.views === 1
          ? `Checked ${browserPageWords(captions.at(-1)!)}`
          : strip.views === 2 && pages.length === 2 && hosts.size === 1
            ? `Checked ${browserPageWords(pages[0]!)} and ${browserPageWords(pages[1]!)}`
            : `Checked ${strip.views} pages`
    } in the browser`;
  const verdict = checksVerdict(checks);
  const startedMs = Date.parse(strip.checks[0]!.anchorAt);
  const endedMs = Date.parse(latest.settledAt ?? latest.anchorAt);
  const tookMs = endedMs - startedMs;
  // How long the row took, from its first check; one still being taken says
  // so — its time ticks on the now line alone.
  const time = running
    ? STILL_RUNNING
    : Number.isFinite(tookMs) && tookMs >= 1000
      ? formatWorkDuration(tookMs)
      : null;
  const failed = checks.failures > 0;
  const failure: Failure | null = !failed ? null : undone ? "undone" : "broken";
  const takes = strip.checks.some(
    (check) => check.screenshot || check.phase === "running" || checks.stateOf(check) === "failed",
  );
  const takesRef = useRef<HTMLDivElement>(null);
  useTakesGlide(takesRef);
  // A look at the Mate's own design is its line alone: the page stands with the step that drew it
  // and, large, with the answer, so the browser's picture of it would be the same page again, and
  // its address under it says nothing a person reads.
  const ownPages = designWords !== null;
  if (slotKeys !== undefined) {
    const anyRuns = checks.running;
    const what = pages.length === 1 ? browserPageWords(pages[0]!) : `${pages.length} pages`;
    return (
      <CallRow
        failure={failure}
        kind="checks"
        mark={
          failure === null ? (
            <StepMark did={<DidMark icon={AppWindowIcon} />} running={anyRuns} />
          ) : (
            <FailedMark failure={failure} />
          )
        }
      >
        <div>
          <Headline
            now={
              anyRuns ? (
                <span className="flex h-[1lh] shrink-0 items-center ps-2">
                  <Spinner aria-hidden="true" role="presentation" size="xs" tone="muted" />
                </span>
              ) : null
            }
          >
            <span>
              {designChecksWords(strip.checks, anyRuns) ??
                `${anyRuns ? "Checking" : "Checked"} ${what} in the browser`}
            </span>
          </Headline>
        </div>
        <div
          ref={takesRef}
          className="flex flex-wrap gap-x-3 gap-y-2 pt-2 empty:hidden"
          data-slot-takes
        >
          {(ownPages ? [] : strip.checks).map((check, index) => {
            const took =
              Date.parse(check.settledAt ?? check.anchorAt) -
              Date.parse(check.openedAt ?? check.anchorAt);
            return (
              <SlotTake
                key={slotKeys[index] ?? check.key}
                runKey={slotKeys[index] ?? check.key}
                syncing={ctx.syncing}
                page={browserPageWords(captions[index]!)}
                failed={checks.stateOf(check) === "failed" && !undone}
                time={
                  check.phase === "running" ? (
                    <ElapsedSince since={check.openedAt ?? check.anchorAt} />
                  ) : Number.isFinite(took) && took >= 1000 ? (
                    formatWorkDuration(took)
                  ) : null
                }
              >
                <BrowserTakes
                  threadRef={ctx.threadRef}
                  environmentId={ctx.activeThreadEnvironmentId}
                  onOpenImage={ctx.onImageExpand}
                  quiet={undone}
                  checks={checks}
                  takes={[check]}
                />
              </SlotTake>
            );
          })}
        </div>
      </CallRow>
    );
  }
  // One take with no picture and nothing read opens onto the same check.
  const opens = opensOnto({
    control: "checks",
    checks: strip.checks.length,
    shown: strip.checks.filter(
      (check) =>
        check.screenshot !== undefined ||
        check.browserRead !== undefined ||
        check.explanation !== undefined,
    ).length,
  });
  const head = (
    <Headline
      now={running ? <RunsNow since={latest.openedAt ?? latest.anchorAt} /> : null}
      opens={opens}
      time={time}
      timeTone={failure === "broken" ? "failed" : "muted"}
    >
      <span>
        {words}
        {verdict === null ? null : (
          <span
            className={failure === "broken" ? "text-status-failed-text" : "text-muted-foreground"}
          >
            {` · ${verdict}`}
          </span>
        )}
      </span>
    </Headline>
  );
  return (
    <CallRow
      failure={failure}
      kind="checks"
      mark={failure === null ? <DidMark icon={AppWindowIcon} /> : <FailedMark failure={failure} />}
    >
      {opens ? (
        <DisclosureButton
          label={`${words}${verdict === null ? "" : `, ${verdict}`}. ${disclosure.open ? "Hide" : "Show"} the checks`}
          onToggle={disclosure.toggle}
          open={disclosure.open}
        >
          {head}
        </DisclosureButton>
      ) : (
        <div>{head}</div>
      )}
      {disclosure.open || !takes || ownPages ? null : (
        <div className="pt-2">
          <BrowserTakes
            threadRef={ctx.threadRef}
            environmentId={ctx.activeThreadEnvironmentId}
            onOpenImage={ctx.onImageExpand}
            quiet={undone}
            checks={checks}
            takes={strip.checks}
          />
        </div>
      )}
      {opens && disclosure.open ? (
        <div
          className={cn("pt-2", rises(disclosure.made))}
          data-chat-detail
          data-chat-detail-rises={disclosure.made ? "" : undefined}
        >
          <BrowserStrip
            bare
            environmentId={ctx.activeThreadEnvironmentId}
            onOpenImage={ctx.onImageExpand}
            strip={strip}
            threadRef={ctx.threadRef}
          />
        </div>
      ) : null}
    </CallRow>
  );
}

/**
 * One check's take in the working row's row of them: its picture, the live page while it runs,
 * and under it its page and its clock. A row of the slot by its item's key: where it stood is
 * where it lands from. One joining a row already drawn rises in; a resync's is simply there.
 */
function SlotTake({
  runKey,
  syncing,
  page,
  time,
  failed,
  children,
}: {
  readonly runKey: string;
  /** The conversation catches up: what it brings is simply there. */
  readonly syncing: boolean;
  readonly page: string;
  readonly time: ReactNode;
  readonly failed: boolean;
  readonly children: ReactNode;
}) {
  const shownRef = use(ChatShownContext);
  const [joins] = useState(() => (shownRef?.current ?? false) && !syncing);
  return (
    <div
      className={cn(
        "flex w-32 min-w-0 flex-col gap-1",
        joins && "animate-run-rise motion-reduce:animate-none",
      )}
      data-chat-row
      data-run-key={runKey}
      data-run-rises={joins ? "" : undefined}
    >
      {children}
      <span className="flex min-w-0 items-center gap-1.5">
        <span className="block min-w-0 flex-1 truncate">
          <Text render={<span />} variant="meta">
            {page}
          </Text>
        </span>
        <Text render={<span />} variant={failed ? "error" : "meta"}>
          {time}
        </Text>
      </span>
    </div>
  );
}

/**
 * Takes that move along their row, as one before them lands and the rest close up, glide there
 * from where they stood, sideways: the landing moves rows up and down (`RunChat`), and nothing
 * else moves them across.
 */
function useTakesGlide(takesRef: { readonly current: HTMLDivElement | null }) {
  const placesRef = useRef<ReadonlyMap<string, number>>(new Map());
  useLayoutEffect(() => {
    const takes = takesRef.current;
    if (takes === null || typeof takes.animate !== "function") return;
    const places = new Map<string, number>();
    for (const take of takes.children) {
      if (!(take instanceof HTMLElement) || take.dataset.runKey === undefined) continue;
      // Its place as laid out, never as a glide in flight shows it.
      places.set(take.dataset.runKey, take.offsetLeft);
      const stood = placesRef.current.get(take.dataset.runKey);
      if (stood === undefined || Math.abs(stood - take.offsetLeft) < 0.5) continue;
      if (prefersReducedMotion()) continue;
      for (const animation of take.getAnimations()) {
        if (animation.id === TAKE_GLIDE_ID) animation.cancel();
      }
      take.animate([{ translate: `${stood - take.offsetLeft}px 0` }, { translate: "0 0" }], {
        id: TAKE_GLIDE_ID,
        composite: "add",
        duration: TAKE_GLIDE_MS,
        easing: EASE_OUT_STRONG,
      });
    }
    placesRef.current = places;
  });
}

/** What names a take's glide along its row, so a new one stops only it. */
const TAKE_GLIDE_ID = "slot-take-glide";

/** A take's glide along its row: the motion scale's base step, on its strong ease-out. */
const TAKE_GLIDE_MS = 200;
const EASE_OUT_STRONG = "cubic-bezier(0.23, 1, 0.32, 1)";

/** A service's trouble, in its colour: red while broken, amber while it needs the person. */
export function IncidentMark({ incident }: { readonly incident: IncidentModel }) {
  const ctx = use(TimelineRowCtx);
  const topology = useZeropsTopology(ctx.activeThreadEnvironmentId);
  const lifecycle = useZeropsMateCopies(ctx.activeThreadEnvironmentId);
  const tone = incidentToneNow(
    incident,
    servicesWithStandIns(topology?.services, (hostname) => standInOf(hostname, lifecycle)),
  ).tone;
  return (
    <ActivityIcon
      aria-hidden="true"
      className={cn(
        "size-4 shrink-0",
        tone === "failed"
          ? "text-status-failed-text"
          : tone === "attention"
            ? "text-status-attention-text"
            : "text-muted-foreground",
      )}
    />
  );
}

/** A service that stopped answering, and what became of it: its phases in order. */
export function IncidentBubble({ incident }: { readonly incident: IncidentModel }) {
  return (
    <Bubble kind="incident" size={ROW} tone="tool">
      <span className="font-medium">{incident.hostname}</span>
      <span className="text-muted-foreground">{` ${incident.phases.join(" → ")}`}</span>
    </Bubble>
  );
}
