import { oneOrMany } from "@t3tools/shared/listWords";
import { MOTION } from "@t3tools/shared/brand";
import { agentNameOf } from "@t3tools/shared/threadStatus";
import { ChevronDownIcon } from "lucide-react";
import {
  Fragment,
  use,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import { prefersReducedMotion } from "~/lib/reducedMotion";
import { cn } from "~/lib/utils";
import { formatDayAwareTimestamp } from "~/timestampFormat";
import { HelperFace } from "./RunMarks";
import { keyedByOccurrence } from "./keyedByOccurrence";
import { RunShimmer } from "./RunShimmer";
import { NOW_DOTS, RUN_NOW_HEAD, RUN_NOW_LINE, RUN_NOW_VERB, RUN_NOW_WORDS } from "./runTray";
import { TypingDots } from "./RunTypingDots";
import { MateFace } from "../zerops/primitives";
import { useChangedSinceShown } from "~/hooks/useChangedSinceShown";
import type { TurnDraft } from "@t3tools/client-runtime/zerops/work/turnSubject";
import type { BrokeOff, OutcomeModel } from "./conversation.logic";
import { DraftChip } from "./DraftChip";
import { Button } from "../ui/button";
import { Text } from "../ui/text";
import { mateFailureWords, mateRestartWords } from "@t3tools/client-runtime/data/mateStatus";
import { calmClockMs } from "./nowLineCalm.logic";
import { useCalmLine } from "./useCalmLine";
import { useRunEffort } from "./runResultFacts";
import { LimitContinue } from "./ConversationRows";
import { ReasonWords } from "./ReasonWords";
import type { RunStatus } from "./timelineRows/row";
import type { TurnHeaderActivity } from "./liveCalls.logic";
import {
  formatClock,
  nowLineFace,
  nowLineOf,
  nowLineWords,
  pausedHeadWords,
  severalCallsWords,
  type NowLine as NowLineModel,
  cardHeadLine,
  thoughtOpening,
  underHeadWords,
  runClockMs,
  RUN_END_PRESSES,
  saidNothing,
} from "./runCard.logic";
import { useEngineLiveNow } from "./useEngineLiveMessage";
import { handDoingWords } from "./handDoing.logic";
import { liveDoingKey, useLiveDoing } from "~/zerops/designs/liveDoing";
import { useRecordedPerson } from "~/zerops/useZeropsMateOwners";
import { TimelineRowActivityCtx, TimelineRowCtx } from "./timelineContext";
import { operationNowWords, stepNowWords } from "~/zerops/runSteps/nowWords";
import type { WorkStep } from "~/zerops/runSteps/steps";

// ---------------------------------------------------------------------------
// The now line
// ---------------------------------------------------------------------------

/**
 * The run's clock, m:ss, counting while the run goes on — the Mate's own
 * time: it stands still while a question waits on the person. Its text node
 * updates, the line never re-renders.
 */
function RunTicker({ status }: { readonly status: RunStatus }) {
  const ref = useRef<HTMLSpanElement>(null);
  // What it last showed: it never counts back (`calmClockMs`).
  const last = useRef<{ readonly run: string; readonly ms: number } | null>(null);
  const { startedAt, waitingSince, waitedMs, ran } = status;
  const elapsed = () => runClockMs(status, Date.now());
  const read = () => {
    const ms = calmClockMs(last.current, startedAt, elapsed());
    last.current = { run: startedAt, ms };
    return formatClock(ms);
  };
  // A steady clock: each second turns on the run's own second, however often
  // the card draws — a draw never restarts the count, so no second is ever
  // skipped or held twice.
  const paint = useEffectEvent((): number => {
    if (ref.current) ref.current.textContent = read();
    const into = elapsed() % 1000;
    return Number.isFinite(into) && into >= 0 ? into : 0;
  });
  useEffect(() => {
    if (waitingSince !== null) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      timer = setTimeout(tick, 1000 - paint() + 5);
    };
    tick();
    return () => clearTimeout(timer);
  }, [startedAt, waitingSince, waitedMs, ran?.ms, ran?.since, ran?.personMs]);
  return (
    <span
      ref={ref}
      className="tabular-nums text-foreground in-data-run-now-meta:text-inherit"
      data-work-line-clock
    >
      {read()}
    </span>
  );
}

/**
 * A step as the now line says it, sweeping while it runs: its own words and a
 * command's code after them, a call said plainly with the names it took in mono.
 */
function StepNowWords({
  step,
  sweeps = true,
  codeAfter = true,
}: {
  readonly step: WorkStep;
  /** The one step on the line sweeps; a line each of several at once stands still. */
  readonly sweeps?: boolean;
  /** A command's first line after its words — not where its whole stands under them. */
  readonly codeAfter?: boolean;
}) {
  if (step.kind !== "command" && step.phrase !== null) {
    return (
      <RunShimmer className={RUN_NOW_VERB} inline sweeps={sweeps}>
        {step.phrase.verb}
        {keyedByOccurrence(step.phrase.targets).map(({ key, value }, index, all) => (
          <Fragment key={key}>
            {index === 0 ? " " : index === all.length - 1 ? " and " : ", "}
            <span className="font-mono text-body leading-none">{value}</span>
          </Fragment>
        ))}
        {step.phrase.more > 0 ? ` and ${step.phrase.more} more` : null}
      </RunShimmer>
    );
  }
  return (
    <>
      <RunShimmer className={RUN_NOW_VERB} inline sweeps={sweeps}>
        {stepNowWords(step)}
      </RunShimmer>
      {codeAfter && step.kind === "command" && step.code !== null ? (
        <span className="ms-2 font-mono text-body leading-none text-muted-foreground">
          {step.code}
        </span>
      ) : null}
    </>
  );
}

/** The now line's words, by what the run is doing. */
function NowWords({ line }: { readonly line: NowLineModel }) {
  switch (line.kind) {
    case "thinking":
      return (
        <>
          <span className={RUN_NOW_VERB}>Thinking</span>
          {line.thought === null ? null : (
            <span className="ms-1.5 italic text-muted-foreground">{line.thought}</span>
          )}
        </>
      );
    case "step":
      return <StepNowWords step={line.step} />;
    case "operation":
      return (
        <>
          <RunShimmer className={RUN_NOW_VERB} inline sweeps>
            {operationNowWords(line.operation)}
          </RunShimmer>
        </>
      );
    case "several":
      return <span className={RUN_NOW_VERB}>{severalCallsWords(line.calls)}</span>;
    case "waiting":
    case "stopping":
      return <span className={RUN_NOW_VERB}>{nowLineWords(line)}</span>;
    // Out of reach: what the notice says, held, never a sign of work going on.
    case "away":
      return <span className={RUN_NOW_VERB}>{line.words}</span>;
    // Its agent said nothing for a while: the engine's fact, said plainly, never as a failure.
    case "silent":
      return <span className={RUN_NOW_VERB}>{line.words}</span>;
    // Waiting for the usage limit to reset: whose limit; the head's meta says when it goes on.
    case "paused":
      return <span className={RUN_NOW_VERB}>{nowLineWords(line)}</span>;
    case "after":
    case "starting":
      return (
        <>
          <span className={RUN_NOW_VERB}>{nowLineWords(line)}</span>
          <TypingDots className={NOW_DOTS} />
        </>
      );
    case "writing":
      return (
        <>
          <span className={RUN_NOW_VERB}>Writing</span>
          <TypingDots className={NOW_DOTS} />
        </>
      );
    case "condensing":
      return (
        <>
          <span className={RUN_NOW_VERB}>Summarising the earlier conversation</span>
          <TypingDots className={NOW_DOTS} />
        </>
      );
    case "working":
      return <span className={RUN_NOW_VERB}>Working</span>;
    // Over, it is its Mate's line: who, then what its time went to; what it came to opens with
    // its work. Every voice in a conversation leads its turn the same way: a face and a name.
    case "worked":
      return (
        <>
          {line.name === undefined ? null : (
            <span className="me-1.5 font-medium text-foreground">{line.name}</span>
          )}
          <span
            className={cn(
              "tabular-nums",
              line.failed === true ? "text-status-failed-text" : "text-muted-foreground",
            )}
          >
            {line.meta}
          </span>
        </>
      );
  }
}

/** How long the words a line leaves take to go: their fade, and a frame to spare. */
const LINE_LEAVES_MS = MOTION.duration.quick + 16;

/**
 * The words the now line just left, as it last drew them, while they fade
 * where they stood; null once gone, and on a first paint.
 */
function useLeavingLine(
  line: NowLineModel,
  words: string,
): { readonly line: NowLineModel; readonly words: string } | null {
  const drawn = useRef({ line, words });
  const [swap, setSwap] = useState<{
    readonly words: string;
    readonly leaving: { readonly line: NowLineModel; readonly words: string } | null;
  }>({ words, leaving: null });
  if (swap.words !== words) setSwap({ words, leaving: drawn.current });
  useLayoutEffect(() => {
    drawn.current = { line, words };
  });
  const leaving = swap.leaving;
  useEffect(() => {
    if (leaving === null) return;
    const timer = setTimeout(
      () => setSwap((current) => ({ ...current, leaving: null })),
      LINE_LEAVES_MS,
    );
    return () => clearTimeout(timer);
  }, [leaving]);
  return leaving;
}

/**
 * The card's foot, the now line (K10): the Mate's face, what it is doing this
 * moment in words — the step itself while it runs, which lands in the chat
 * above once it ends — and the run's one clock (K3), in ink (S3). The
 * present stands in one place and only its words change, rising into it; the
 * past piles up above it. Once the run is over it is the worked line: who,
 * how long, and what the effort came to.
 */
export function NowLine({
  status,
  now: recordedNow,
  answering,
  outcome,
  end = null,
  settledHere = false,
  head,
}: {
  readonly status: RunStatus;
  readonly now: TurnHeaderActivity | null;
  readonly answering: boolean;
  /** What the run came to: its effort, on the worked line (`useRunEffort`). */
  readonly outcome: OutcomeModel | null;
  /**
   * The card's head (the owner, 2026-10-11): one line at the card's top in every state, the same
   * line live and settled with its words changed in place, and the whole of it the work's toggle.
   */
  readonly head?: {
    /** How many things the run's chat holds: said on the line while it works. */
    readonly steps: number;
    /**
     * The Drafts the turn names (`conversationWorkPlacement`), after its one press: each its number in its stop's
     * ink, going to its card.
     */
    readonly drafts?: ReadonlyArray<TurnDraft>;
    readonly toggle: {
      readonly open: boolean;
      readonly onToggle: () => void;
      /** The person is about to press it: what it opens is read. */
      readonly onIntent?: () => void;
    } | null;
  };
  /** Its right column: what the person can do with the run, and while it is live its clock. */
  readonly end?: ReactNode;
  /**
   * The person watched the run end here: its worked line takes the working
   * row's place rising into it, as the line's words change in place — never a
   * swap in one frame (run 11).
   */
  readonly settledHere?: boolean;
}) {
  const now = useEngineLiveNow(recordedNow);
  const ctx = use(TimelineRowCtx);
  const stopper = useRecordedPerson(status.stoppedBy ?? null);
  const { isCompacting, isStopping } = use(TimelineRowActivityCtx);
  const worked = useRunEffort(outcome);
  const chips = head?.drafts ?? [];
  const effort = worked.words;
  const baseLine = nowLineOf({
    status,
    now,
    answering,
    compacting: isCompacting,
    speaker: ctx.speaker.name,
    effort,
    stopping: isStopping === true,
    asker: ctx.asker,
    stopper,
    at: (iso) => formatDayAwareTimestamp(iso, ctx.timestampFormat, Date.now(), "within"),
  });
  // The design beside the conversation says on its Mate's hand what this card says it does.
  const doing = status.live ? handDoingWords(baseLine) : null;
  const thread = ctx.threadRef;
  useEffect(() => {
    // Only the live card tells; a settled one says nothing, never clearing the live one's words.
    if (!thread || doing === null) return;
    const key = liveDoingKey(thread);
    useLiveDoing.getState().tell(key, doing);
    return () => useLiveDoing.getState().tell(key, null);
  }, [doing, thread]);
  const restarted =
    !status.live && status.interruption !== undefined
      ? mateRestartWords(ctx.speaker.name, status.interruption, (iso) =>
          formatDayAwareTimestamp(iso, ctx.timestampFormat),
        )
      : undefined;
  const interruptedWords =
    restarted !== undefined && status.interruption !== undefined
      ? status.interruption.continuation === "automatic" ||
        status.interruption.continuation === "requested"
        ? `${restarted} · carries on in a moment`
        : status.interruption.continuation === "continued"
          ? `${restarted} · carried on where it stopped`
          : `Interrupted — ${restarted}`
      : null;
  const latest: NowLineModel =
    interruptedWords === null
      ? baseLine
      : {
          kind: "worked",
          words: interruptedWords,
          effort: null,
          meta: interruptedWords,
        };
  // A line once shown stands a moment, and a burst shows its latest only
  // (`nowLineCalm.logic`); the run's end shows at once. As the card's head it says the run, never
  // its step: the card shows that under it.
  const said = head === undefined ? latest : cardHeadLine(latest);
  const line = useCalmLine(said, nowLineWords(said), !status.live);
  // Its face says what the Mate does this moment, whatever the head's words say.
  const settledFace = nowLineFace(head === undefined ? line : latest, status);
  const restartPending =
    !status.live &&
    status.interruption?.continuation === "manual" &&
    ctx.interruption != null &&
    ctx.interruption.turnId === status.interruption.turnId &&
    ctx.interruption.messageId === status.interruption.messageId;
  const face = restartPending ? { ...settledFace, state: "needs" as const } : settledFace;
  const words = nowLineWords(line);
  // The line's words change in place as the run goes: the old ones leave
  // where they stood as the new ones rise into it, so a change reads as the
  // same line saying something new.
  const wordsChanged = useChangedSinceShown(words);
  const [risesIn] = useState(settledHere);
  const leaving = useLeavingLine(line, words);
  // Out of sight or under reduced motion its words are simply there.
  const moves =
    !prefersReducedMotion() &&
    (typeof document === "undefined" || document.visibilityState !== "hidden");
  // Over, its line stands on one line: where the column has no room for all of it, its second count
  // gives way ("worked 30s · 6 commands") and stands with the rest of them under its opened
  // work, and only then are its words cut. Read
  // once the browser has laid the line out, before that frame's paint, and again when the line's
  // room changes: read in the commit, every card forced the page's layout on every render
  // (12-30 ms a conversation switch, 2026-12-24).
  const wordsRef = useRef<HTMLDivElement>(null);
  const [tight, setTight] = useState(false);
  const gives =
    line.kind === "worked" && line.failed !== true && head !== undefined && worked.facts.length > 1;
  const brief = gives && tight;
  useLayoutEffect(() => {
    const element = wordsRef.current;
    if (!gives || element === null || typeof ResizeObserver === "undefined") return;
    let width: number | null = null;
    const rooms = new ResizeObserver(() => {
      const widened = width !== null && element.clientWidth !== width;
      width = element.clientWidth;
      const lineHeight = Number.parseFloat(getComputedStyle(element).lineHeight);
      // The line itself: the rest of its counts stand on a row of their own under it.
      const { top, bottom } = element.getBoundingClientRect();
      const under = element.querySelector("[data-run-now-rest]")?.getBoundingClientRect().top;
      const wraps = Number.isFinite(lineHeight) && (under ?? bottom) - top > lineHeight * 1.5;
      // Its whole words measured on another room are measured again on this one.
      flushSync(() => setTight((held) => (held ? !widened : wraps)));
    });
    rooms.observe(element);
    return () => rooms.disconnect();
  }, [gives]);
  const headWords = (
    // A change of the words cross-fades in place, paced to once a second (`nowLineCalm.logic`); a
    // first paint is simply there. Over, the line says what the run came to whole: narrow, it
    // wraps rather than cut.
    <span
      key={words}
      className={cn(
        RUN_NOW_HEAD,
        head !== undefined && "inline",
        line.kind === "worked" && !brief && "whitespace-normal",
        (wordsChanged || risesIn) && moves && "animate-run-now-in",
      )}
    >
      <NowWords line={line} />
    </span>
  );
  const toggle = head?.toggle ?? null;
  // Its log hidden while it works, the head says what happens now under its
  // line (the board, 2026-11-10): the working row is the hidden work's too.
  const under = useCalmLine(latest, nowLineWords(latest), !status.live);
  const sub =
    head === undefined || !status.live || toggle === null || toggle.open
      ? null
      : underHeadWords(
          under,
          now?.kind === "thinking"
            ? thoughtOpening(now.messages.map((message) => message.text).join("\n\n"))
            : null,
        );
  // Its name line says what the run did in its two weightiest counts ("6 commands · 2 pages checked
  // in the browser"), open or not; its work opened, the counts left out stand under it, with its
  // steps.
  const facts =
    line.kind !== "worked" || head === undefined || worked.facts.length === 0
      ? null
      : (brief ? worked.facts.slice(0, 1) : worked.facts).join(" · ");
  const left =
    line.kind !== "worked" || line.effort === null || head === undefined || toggle?.open !== true
      ? []
      : [...(brief ? worked.facts.slice(1) : []), ...worked.rest];
  // How many steps it took goes with the counts the head left out: alone it says nothing new.
  const rest =
    left.length === 0 || head === undefined || head.steps === 0
      ? left
      : [...left, `${head.steps} ${oneOrMany(head.steps, "step", "steps")}`];
  const restWords = rest.length === 0 ? null : rest.join(" · ");
  // A run that said nothing: the latest one offers to ask where it stands, unless it waits on its
  // own Continue.
  const askWhere =
    !restartPending && saidNothing(status) && status.latest === true && ctx.onAimMessage != null ? (
      <Button
        className="relative z-1"
        data-run-ask-where=""
        onClick={() => ctx.onAimMessage?.(RUN_END_PRESSES.askWhere.message)}
        size="xs"
        variant="secondary"
      >
        {RUN_END_PRESSES.askWhere.press}
      </Button>
    ) : null;
  return (
    <div
      className={cn(
        RUN_NOW_LINE,
        status.live && "min-h-8",
        // A line under the run's line: the head hangs from its first line.
        (sub !== null || restWords !== null) && "items-start",
        // The whole head is the work's toggle: its words stand over the press.
        head !== undefined && "relative *:not-data-run-now-fold:pointer-events-none",
        // A working card's last row brings 8 px of its own over the card's foot, as the working
        // row does; its head alone (starting, waiting, its work folded) stood 4 px short of it.
        head !== undefined && "[[data-run-live]>&:not(:has(~:not([hidden],:empty)))]:pb-2",
      )}
      data-run-now={line.kind}
      data-run-sub={sub === null && restWords === null ? undefined : ""}
      data-run-head={head === undefined ? undefined : ""}
      data-run-status={
        line.kind === "worked" ? status.face : line.kind === "waiting" ? "waiting" : "working"
      }
    >
      {/* The whole line is the work's toggle: its words say what it opens. */}
      {toggle === null ? null : (
        <Button
          aria-expanded={toggle.open}
          className="group/fold absolute inset-y-0 -inset-x-1.5"
          data-run-now-fold=""
          onClick={toggle.onToggle}
          onFocus={toggle.onIntent}
          onPointerEnter={toggle.onIntent}
          variant="bare"
        >
          <span className="sr-only">{toggle.open ? "Hide work" : "Show work"}</span>
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-control transition-colors duration-150 ease-out-strong group-hover/fold:bg-item-hover"
          />
        </Button>
      )}
      {/* The Mate's face opens its turn's line, at work and after: it is what tells the Mate's
          line from every other grey line, and at work it carries the run's state. */}
      {ctx.speaker.helper ? (
        <HelperFace />
      ) : (
        <MateFace
          gaze={face.gaze}
          greets
          known={ctx.arrivedAfter !== null && !ctx.syncing}
          shape={ctx.speaker.shape}
          size={20}
          state={face.state}
          tint={ctx.speaker.tint}
        />
      )}
      <div
        className={cn(
          RUN_NOW_WORDS,
          // A live head keeps one line beside its clock.
          head !== undefined && (status.live || brief) && "truncate",
        )}
        data-work-line={status.face}
        ref={wordsRef}
      >
        {leaving === null ? null : (
          // The old words leave where they stood, on the run's line; under reduced
          // motion a change is a cut.
          <span
            aria-hidden="true"
            className={cn(
              RUN_NOW_HEAD,
              "pointer-events-none absolute inset-x-0 top-0 animate-run-now-out motion-reduce:hidden",
            )}
            key={leaving.words}
          >
            <NowWords line={leaving.line} />
          </span>
        )}
        {headWords}
        {facts === null ? null : (
          <span className="text-muted-foreground" data-run-now-facts="">
            {" · "}
            {facts}
          </span>
        )}
        {head !== undefined && status.live ? (
          <span className="tabular-nums text-muted-foreground">
            {/* Waiting for the reset, it says when it goes on where its clock stood (B5). */}
            {status.paused === undefined
              ? null
              : ` · ${
                  pausedHeadWords({
                    provider: status.paused.provider,
                    resetsAt: status.paused.resetsAt,
                    // The Mate's engine goes on by itself at the reset; elsewhere, the server's switch.
                    automatic:
                      ctx.usageContinueTries === true || ctx.usagePause?.autoResume === true,
                    timestampFormat: ctx.timestampFormat,
                  }).meta
                }`}
            {/* Its count says how much its folded work holds; open, the work says it. */}
            {head.steps > 0 && head.toggle?.open === false
              ? ` · ${head.steps} ${oneOrMany(head.steps, "step", "steps")}`
              : null}
          </span>
        ) : null}
        {/* Its chevron stands after its words, at work and after: the line's one press opens its
            work, and the clock keeps the right edge whether there is work to open yet or not. */}
        {toggle === null ? null : (
          // A word joiner holds the chevron to the line's last word: wrapped on a phone, it never
          // stands alone on a line of its own.
          <span className="whitespace-nowrap">
            {"\u2060"}
            <ChevronDownIcon
              aria-hidden="true"
              className="ms-0.5 inline size-3.5 align-middle text-muted-foreground transition-[rotate] duration-150 ease-out-strong data-open:rotate-180 motion-reduce:transition-none"
              data-open={toggle.open ? "" : undefined}
            />
          </span>
        )}
        {chips.length === 0 ? null : (
          // Its own presses over the line's: each goes to its Draft's card. They stand on the middle
          // of the line, whichever it wraps to.
          <span className="pointer-events-auto relative z-1 ms-2 inline-flex h-lh items-center gap-1 align-top">
            {chips.map((draft) => (
              <DraftChip draft={draft} key={`${draft.appId}#${draft.number}`} />
            ))}
          </span>
        )}
        {restWords === null ? null : (
          <span className="mt-0.5 block min-w-0 truncate text-muted-foreground" data-run-now-rest>
            {restWords}
          </span>
        )}
        {sub === null ? null : (
          <span className="mt-0.5 block min-w-0 truncate text-muted-foreground" data-run-now-sub>
            {sub}
          </span>
        )}
        {/* What a screen reader hears: the line's words as they change —
            never the thought's latest words or a step's ticking time. */}
        {status.live && (head === undefined || head.toggle?.open === false) ? (
          <span className="sr-only" role="status">
            {words}
          </span>
        ) : null}
      </div>
      {head !== undefined ? (
        // The head's right edge, the card's: its clock while it works; a run that waits on a
        // Continue offers that too.
        <span
          className={cn(
            "flex items-center gap-2 *:not-aria-hidden:pointer-events-auto",
            (sub !== null || restWords !== null) && "h-5",
          )}
        >
          {status.paused !== undefined ? (
            <LimitContinue
              pause={status.paused}
              speaker={ctx.speaker}
              limit={ctx.limit}
              onContinue={ctx.onUsageContinue ?? null}
              triesBeforeReset={ctx.usageContinueTries === true}
              blockedByAnswer={ctx.queueBlockedByAnswer === true && ctx.usageContinueTries !== true}
              timestampFormat={ctx.timestampFormat}
            />
          ) : null}
          {restartPending ? (
            ctx.queueBlockedByAnswer ? (
              <span>Answer the pending question to continue.</span>
            ) : (
              <Button
                className="relative z-1"
                variant="ghost"
                size="sm"
                disabled={ctx.onRestartContinue == null}
                onClick={() => ctx.onRestartContinue?.(status.interruption!)}
              >
                Continue
              </Button>
            )
          ) : null}
          {status.live && status.paused === undefined ? (
            <Text variant="description" data-run-now-meta="">
              <RunTicker status={status} />
            </Text>
          ) : null}
          {askWhere}
        </span>
      ) : status.live ? (
        (end ?? (
          <Text variant="description" data-run-now-meta="">
            <RunTicker status={status} />
          </Text>
        ))
      ) : restartPending && ctx.queueBlockedByAnswer ? (
        <span className="flex items-center gap-2">
          <span>Answer the pending question to continue.</span>
          {end}
        </span>
      ) : restartPending ? (
        <span className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            disabled={ctx.onRestartContinue == null}
            onClick={() => ctx.onRestartContinue?.(status.interruption!)}
          >
            Continue
          </Button>
          {end}
        </span>
      ) : (
        (end ?? askWhere ?? <span />)
      )}
      {/* A run that broke off ends on why, under its line, in the words the
          server gave it: never a stack. Watched as it ends, its room opens
          as the line settles — never a jump of the card. */}
      {!status.live && status.brokeOff !== undefined ? (
        <BrokeOffLine brokeOff={status.brokeOff} latest={status.latest === true} rises={risesIn} />
      ) : null}
      {!status.live && status.stopUnanswered === true ? (
        <Text
          className={cn(
            "min-w-0 pt-0.5 [grid-column:2/-1]",
            risesIn && "motion-safe:animate-room-open",
          )}
          data-run-stop-unanswered=""
          render={<p />}
          variant="description"
        >
          {ctx.driver == null ? "The agent" : agentNameOf(ctx.driver)} did not answer the Stop, so
          its session was closed.
        </Text>
      ) : null}
    </div>
  );
}

/**
 * Why a run broke off, under its line, in the turn's ink: the line already says it broke off, in
 * the failed ink, so the reason is told once, and where the server named none there is no line.
 * The latest run offers Try again. When a later run begins, the press leaves; its room stays,
 * unseen, while the line stays on screen — a wrapped line never shrinks the card under the
 * person's eyes. Drawn anew, the line is its reason alone.
 */
function BrokeOffLine({
  brokeOff,
  latest,
  rises,
}: {
  readonly brokeOff: BrokeOff;
  /** The conversation's latest run: it offers to try again. */
  readonly latest: boolean;
  /** Watched as the run ends: its room opens as the line settles. */
  readonly rises: boolean;
}) {
  const ctx = use(TimelineRowCtx);
  const offers =
    latest && brokeOff.quiet !== true && brokeOff.settled !== true && ctx.onTryAgain != null;
  const [offered, setOffered] = useState(offers);
  if (offers && !offered) setOffered(true);
  // A usage limit or a refused sign-in in the voice the Mate's other surfaces use; a refused
  // attempt is a quiet record in its own words.
  const reason =
    brokeOff.reason === null
      ? null
      : brokeOff.quiet === true
        ? brokeOff.reason
        : mateFailureWords(brokeOff.reason, ctx.driver, ctx.speaker.name);
  if (reason === null && !offered) return null;
  return (
    <div
      className={cn(
        "grid min-w-0 justify-items-start gap-2 pt-0.5 [grid-column:2/-1]",
        rises && "motion-safe:animate-room-open",
      )}
      data-run-broke-off
    >
      {reason === null ? null : (
        <p
          className={cn(
            "min-h-0 min-w-0 overflow-hidden text-prose",
            brokeOff.quiet === true ? "text-muted-foreground" : "text-foreground",
          )}
        >
          <ReasonWords words={reason} />
          {/* What to do next is the press where it stands; words only where it does not. */}
          {brokeOff.next === null || offered ? null : ` ${brokeOff.next}`}
        </p>
      )}
      {offered ? (
        <Button
          aria-hidden={offers ? undefined : true}
          className={cn("pointer-events-auto relative z-1", !offers && "invisible")}
          data-run-try-again=""
          onClick={() => ctx.onTryAgain?.(brokeOff.run)}
          size="xs"
          variant="secondary"
        >
          {RUN_END_PRESSES.tryAgain.press}
        </Button>
      ) : null}
    </div>
  );
}
