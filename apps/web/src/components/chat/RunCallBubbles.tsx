import { DesignFileLink } from "../zerops/designs/app/DesignFileLink";
import { StepDrawn } from "../zerops/designs/app/StepDrawn";
import { drawnLineKey, drawnLinePath, type DrawnLine } from "../zerops/designs/app/stepPages.logic";
import { screenWords } from "@t3tools/client-runtime/zerops/designLooks";
import { designFileKind } from "@t3tools/shared/design/format";
import type { ScopedThreadRef } from "@t3tools/contracts";
import {
  FilePenLineIcon,
  FileTextIcon,
  GlobeIcon,
  ImageIcon,
  SearchIcon,
  SquareTerminalIcon,
  WrenchIcon,
  type LucideIcon,
} from "lucide-react";
import { use, useMemo, type ReactNode } from "react";

import { AssetImage } from "~/assets/AssetImage";
import { cn } from "~/lib/utils";
import { META, rises } from "./RunBubble";
import { DidMark, StepMark, RunsNow, type Failure, FailedMark } from "./RunMarks";
import { CappedBox } from "./RunCappedBox";
import { DisclosureButton, Headline, useDisclosure, Well, WELL } from "./RunDisclosure";
import { CallRow } from "./RunCallRow";
import { CommandScript } from "./CommandScript";
import { CallOutput } from "./CallOutput";
import { FileLine, FileWriteDetail } from "./FileWriteDetail";
import { stepWriteCalls } from "./fileWrites.logic";
import { useAssetUrlState } from "../../assets/assetUrls";
import { formatWorkDuration } from "./conversation.logic";
import { quickCallsWords, quickCallsSpanMs } from "./quickCalls.logic";
import { useLineCut } from "./useLineCut";
import { oneOrMany } from "@t3tools/shared/listWords";
import { opensOnto } from "./opens.logic";
import { useStepPrints } from "./stepPrints";
import { useRests } from "./useRests";
import type { ExpandedImagePreview } from "./ExpandedImagePreview";
import { TimelineRowCtx } from "./timelineContext";
import { StepRunsNow } from "./StepRunsNow";
import { waitsOnPlatform } from "./stepRunsNow.logic";

import { stepNowWords } from "~/zerops/runSteps/nowWords";
import {
  commandWords,
  stepOf,
  type StepKind,
  type StepPhrase,
  type WorkStep,
} from "~/zerops/runSteps/steps";
import { jobStoodAt, stepTime } from "./runStepTime";
import { ElapsedSince } from "./ConversationRows";
import {
  ChatLineContext,
  InSlotContext,
  ListedContext,
  MateAwaySinceContext,
  ResultPicturesContext,
} from "./runCardContext";
import type { ChatLine } from "./runChatLine";
import { PictureFrame } from "~/components/ui/picture-frame";
import { Button } from "~/components/ui/button";
import { Loading } from "~/components/ui/loading";
import { Skeleton } from "~/components/ui/skeleton";

// ---------------------------------------------------------------------------
// Its calls
// ---------------------------------------------------------------------------

/**
 * A call said plainly: the verb and the names it took in the row's ink — the
 * names in mono where the code knows them, a file by its name alone, never
 * in a chip.
 */
function PhraseWords({
  phrase,
  paths = NO_PATHS,
  changed = false,
}: {
  readonly phrase: StepPhrase;
  /** The names are what it changed: in ink, down one column of a grey log. */
  readonly changed?: boolean;
  /** The files its calls wrote, whole: a design's file among them is said by its name. */
  readonly paths?: ReadonlyArray<string>;
}) {
  const name = (target: string) => {
    const plain = (
      <span
        className={cn(
          "min-w-0 break-words",
          phrase.code && "font-mono text-line",
          changed && "text-foreground",
        )}
      >
        {target}
      </span>
    );
    const path = paths.find((each) => each === target || each.endsWith(`/${target}`));
    return path === undefined ? plain : <DesignFileLink path={path}>{plain}</DesignFileLink>;
  };
  const parts: ReactNode[] = [];
  const seen = new Map<string, number>();
  phrase.targets.forEach((target, index) => {
    const occurrence = seen.get(target) ?? 0;
    seen.set(target, occurrence + 1);
    const last = index === phrase.targets.length - 1;
    parts.push(
      <span key={`${target}#${occurrence}`}>
        {index > 0 ? <span>{last && phrase.more === 0 ? " and " : ", "}</span> : null}
        {name(target)}
      </span>,
    );
  });
  return (
    <span>
      <span>{phrase.verb}</span>
      {phrase.targets.length > 0 ? " " : null}
      {parts}
      {phrase.more > 0 ? <span> and {phrase.more} more</span> : null}
    </span>
  );
}

const NO_PATHS: ReadonlyArray<string> = [];

/** The pictures a step looked at, as themselves: small, each one opening the picture viewer. */
function StepPictures({ step }: { readonly step: WorkStep }) {
  const inResult = use(ResultPicturesContext);
  const { threadRef, onImageExpand } = use(TimelineRowCtx);
  const shown = step.entries.flatMap((entry) =>
    stepOf(entry, undefined, false)
      .images.filter((path) => !inResult.has(path))
      .map((path) => ({ key: `picture:${entry.id}:${path}`, path })),
  );
  if (shown.length === 0 || threadRef === null) return null;
  return (
    <span className="flex min-w-0 flex-wrap gap-1.5 pt-2">
      {shown.map(({ key, path }) => (
        <StepPicture key={key} onOpen={onImageExpand} path={path} threadRef={threadRef} />
      ))}
    </span>
  );
}

function StepPicture({
  path,
  threadRef,
  onOpen,
}: {
  readonly path: string;
  readonly threadRef: ScopedThreadRef;
  readonly onOpen: (preview: ExpandedImagePreview) => void;
}) {
  const asset = useAssetUrlState(threadRef.environmentId, {
    _tag: "workspace-file",
    threadId: threadRef.threadId,
    path,
  });
  const name = path.split("/").pop() || path;
  if (asset._tag === "Loading") {
    return (
      <Loading label={name}>
        <Skeleton className="h-20 w-32" surface="card" />
      </Loading>
    );
  }
  if (asset._tag !== "Success") {
    return <span className={cn(META, "text-muted-foreground")}>{name} is not there any more</span>;
  }
  return (
    <Button
      aria-label={`Open ${name}`}
      className="block h-20 w-32 cursor-zoom-in"
      onClick={() => onOpen({ images: [{ src: asset.url, name }], index: 0 })}
      variant="bare"
    >
      <PictureFrame className="size-full" size="control">
        <AssetImage
          loading="lazy"
          decoding="async"
          alt={name}
          className="block size-full object-cover object-top"
          src={asset.url}
        />
      </PictureFrame>
    </Button>
  );
}

/** Each kind of call's mark, leading its box. */
const STEP_GLYPH: Record<StepKind, LucideIcon> = {
  command: SquareTerminalIcon,
  read: FileTextIcon,
  search: SearchIcon,
  edit: FilePenLineIcon,
  web: GlobeIcon,
  look: ImageIcon,
  tool: WrenchIcon,
};

/** What a command nothing described is said by where its code, beside it, already says as much. */
const SAYS_ITS_CODE: ReadonlySet<string> = new Set(
  ["", "git"].flatMap((program) => [commandWords(program, true), commandWords(program, false)]),
);

/**
 * A command's code on its line, after its words: its first line and how many more it has, in mono
 * and grey, the same in the working row and in the log, so every step is one line and what it ran
 * is read without a press (the board, 2026-12-27).
 */
function CodeOnLine({
  script,
  alone = false,
}: {
  readonly script: string;
  /** It is the whole line, in the line's own ink. */
  readonly alone?: boolean;
}) {
  const [first = "", ...rest] = script.trimEnd().split("\n");
  return (
    <span
      className={cn(
        "flex min-w-0 items-baseline gap-2",
        !alone && "flex-1 basis-[8ch] text-muted-foreground",
      )}
    >
      <code className="min-w-0 truncate font-mono text-line">{first}</code>
      {rest.length === 0 ? null : (
        <span className="shrink-0 text-line tabular-nums">{`+${rest.length} ${oneOrMany(rest.length, "line", "lines")}`}</span>
      )}
    </span>
  );
}

/** A command's code opened: all of it in a well, its grammar tinting its ink (`CommandScript`). */
function CodeWhole({ script }: { readonly script: string }) {
  return (
    <Well copies="the command" part="code" value={script}>
      <code className="block font-mono whitespace-pre-wrap break-words text-foreground/80">
        <CommandScript script={script} />
      </code>
    </Well>
  );
}

/**
 * The files of the Mate's designs the server saw the run draw that no call of its own names (a
 * shell's write, a subagent's), those that came after one line of its log together: a line of
 * the log as a step that wrote them would be, the pages under it while it is the newest to hold
 * them (`StepDrawn`).
 */
export function DrewBubble({ drawn }: { readonly drawn: ReadonlyArray<DrawnLine> }) {
  const entries = useMemo(
    () => drawn.flatMap((each) => (each.how === "removed" ? [] : [{ id: drawnLineKey(each) }])),
    [drawn],
  );
  const stands = drawn.filter((each) => each.how !== "removed");
  const removed = drawn.filter((each) => each.how === "removed");
  const named = (each: DrawnLine) =>
    designFileKind(each.file) === "theme" ? (
      "the theme"
    ) : (
      <DesignFileLink path={drawnLinePath(each)}>{screenWords(each.file)}</DesignFileLink>
    );
  const listed = (all: ReadonlyArray<DrawnLine>, name: (each: DrawnLine) => ReactNode) =>
    all.map((each, index) => (
      <span key={drawnLineKey(each)}>
        {index === 0 ? " " : index === all.length - 1 ? " and " : ", "}
        {name(each)}
      </span>
    ));
  return (
    <CallRow kind="drew" mark={<DidMark icon={STEP_GLYPH.edit} />}>
      <div>
        <Headline>
          <span>
            {stands.length === 0
              ? null
              : stands.every((each) => designFileKind(each.file) === "theme")
                ? "Changed"
                : "Drew"}
            {listed(stands, named)}
            {removed.length === 0 ? null : stands.length === 0 ? "Removed" : " · removed"}
            {listed(removed, (each) => screenWords(each.file))}
          </span>
        </Headline>
      </div>
      {entries.length === 0 ? null : <StepDrawn step={{ entries }} />}
    </CallRow>
  );
}

/**
 * A call the Mate made, as its row, the same in the working row and in the log: led by its Mate's
 * face while it runs and by what kind of call it was once it is over, how it stands on the card's
 * right edge. A command says what it was for and what it ran on its one line; one that nothing
 * described is its code. Pressed, wherever it stands, the row opens its code whole in place, and
 * what it printed under it; open as it lands, it lands open.
 */
export function StepBubble({
  step,
  undone = false,
}: {
  readonly step: WorkStep;
  /** It failed, and a later step undid it or its run ended well: quiet, not red (K9). */
  readonly undone?: boolean;
}) {
  const inSlot = use(InSlotContext);
  const stepPaths = useMemo(
    () => step.entries.flatMap((entry) => entry.changedFiles ?? []),
    [step.entries],
  );
  const script = step.kind === "command" ? (step.script ?? step.code) : null;
  const disclosure = useDisclosure(false, "open");
  const running = step.state === "running";
  // Asked as the pointer rests on the row: the press then opens onto all of it at once.
  const [rested, pointer] = useRests();
  const from = useStepPrints(step, rested || disclosure.open);
  const { outputs, prints } = from;
  const writeCalls = stepWriteCalls(step);
  const failure: Failure | null = step.state !== "failed" ? null : undone ? "undone" : "broken";
  // Its job runs on in the background: its row ticks the job's clock, the one place it ticks.
  const job = step.background?.state === "running" ? step.background : null;
  const awaySince = use(MateAwaySinceContext);
  const stoodAt = job === null ? null : jobStoodAt(job, awaySince);
  const time = job === null ? stepTime(step) : (stoodAt ?? <ElapsedSince since={job.startedAt} />);
  // Described by nobody, "Ran a command" says nothing its code does not: the line is the code.
  const undescribed = script !== null && step.words !== null && SAYS_ITS_CODE.has(step.words);
  const title = (undescribed ? step.code : step.words) ?? step.code ?? "A command";
  // Its line says a short command whole; what it cuts of a longer one is behind its press, and
  // opened stands in its well in place of the line's: never the same code twice.
  const [lineCut, watchLine] = useLineCut(`${step.words ?? ""}\n${script ?? ""}`);
  const codeCut = script !== null && (lineCut || script.trimEnd().includes("\n"));
  const inWell = codeCut && disclosure.open;
  const opens = opensOnto({
    control: "step",
    step,
    codeCut: codeCut || disclosure.open,
    prints,
  });
  const headline = (
    <Headline
      code={script === null || undescribed || inWell ? null : <CodeOnLine script={script} />}
      line={script === null || (inWell && !undescribed) ? undefined : watchLine}
      now={running && inSlot ? <RunsNow since={step.startedAt} /> : null}
      opens={opens}
      running={running}
      time={
        failure !== null
          ? "Failed"
          : step.state === "stopped"
            ? "Stopped"
            : step.state === "declined"
              ? "Declined"
              : time
      }
      timeTone={failure === "broken" ? "failed" : "muted"}
    >
      {step.kind === "command" ? (
        // Its input not streamed in yet: what it does, never an empty row (run 5).
        undescribed ? (
          <CodeOnLine alone script={script} />
        ) : (
          <span>{step.words ?? (running ? stepNowWords(step) : title)}</span>
        )
      ) : step.phrase !== null ? (
        <PhraseWords changed={step.kind === "edit"} paths={stepPaths} phrase={step.phrase} />
      ) : (
        <span>{title}</span>
      )}
      {/* Only what its names do not count: one file edited three times, never two files once each. */}
      {step.kind === "edit" &&
      step.phrase !== null &&
      step.entries.length > step.phrase.targets.length + step.phrase.more ? (
        <span className="text-muted-foreground">{` · ${step.entries.length} edits`}</span>
      ) : null}
    </Headline>
  );
  return (
    <CallRow
      failure={failure}
      kind={`step:${step.kind}`}
      mark={
        failure !== null ? (
          <FailedMark failure={failure} />
        ) : (
          <StepMark
            busy={job !== null && stoodAt === null}
            did={<DidMark icon={STEP_GLYPH[step.kind]} />}
            running={running}
          />
        )
      }
    >
      {opens ? (
        <DisclosureButton
          // Closed, the whole row is its press, and under a finger half the gap to its neighbours.
          {...(disclosure.open
            ? {}
            : {
                className:
                  "after:absolute after:inset-0 after:content-[''] pointer-coarse:after:-inset-y-1",
              })}
          label={`${title}. ${disclosure.open ? "Hide" : "Show"} ${outputs.length > 0 ? (outputs[0]!.files === undefined ? "what it returned" : "where it is") : writeCalls.length > 0 ? "what it wrote" : "all of its code"}`}
          pointer={pointer}
          onToggle={disclosure.toggle}
          open={disclosure.open}
        >
          {headline}
        </DisclosureButton>
      ) : (
        <div>{headline}</div>
      )}
      {inSlot && running && waitsOnPlatform(step.entries[0]?.toolName) ? (
        <StepRunsNow since={step.startedAt} />
      ) : null}
      {inWell ? (
        <div className={cn("pt-2", rises(disclosure.made))}>
          <CodeWhole script={script} />
        </div>
      ) : null}
      <StepPictures step={step} />
      <StepDrawn step={step} />
      {disclosure.open && outputs.length > 0 ? (
        <div
          className={cn("grid gap-2 pt-2", rises(disclosure.made))}
          data-chat-detail
          data-chat-detail-rises={disclosure.made ? "" : undefined}
        >
          {outputs.map((output) =>
            output.files === undefined ? (
              <CallOutput from={from} key={output.key} output={output} />
            ) : (
              <div className="grid gap-1" key={output.key}>
                {output.files.map((file) => (
                  <FileLine key={file} path={file} />
                ))}
              </div>
            ),
          )}
        </div>
      ) : null}
      {disclosure.open && writeCalls.length > 0 ? (
        <div className={cn("pt-2", rises(disclosure.made))} data-chat-detail>
          <FileWriteDetail
            box={(part, text) => (
              <CappedBox className={WELL} detail part={part}>
                {text}
              </CappedBox>
            )}
            callIds={writeCalls}
          />
        </div>
      ) : null}
    </CallRow>
  );
}

/**
 * Quick calls in a row as one row of the ledger (`quickCalls.logic`): what they were by name, two
 * of a kind and how many more, their time together on the card's right edge — pressed, it opens in
 * place onto each of them, a line apiece. In the working row it is the row the ones still coming
 * join: only its count changes, on one line, so no word shifts for it.
 */
export function QuickCallsBubble({
  lines,
  steps,
}: {
  /** Each of its calls, as the line it is on its own. */
  readonly lines: ReadonlyArray<ChatLine>;
  readonly steps: ReadonlyArray<WorkStep>;
}) {
  const disclosure = useDisclosure(false, "quick");
  const parts = quickCallsWords(steps);
  const span = quickCallsSpanMs(steps);
  const said = parts
    .map(({ verb, names, more }) =>
      [verb, names.join(", "), more > 0 ? `and ${more} more` : ""].filter(Boolean).join(" "),
    )
    .join(", ");
  return (
    <CallRow kind="quick" mark={<DidMark icon={STEP_GLYPH[steps[0]?.kind ?? "tool"]} />}>
      <DisclosureButton
        label={`${said}. ${disclosure.open ? "Hide" : "Show"} each one`}
        onToggle={disclosure.toggle}
        open={disclosure.open}
      >
        <Headline opens time={span !== null && span >= 1000 ? formatWorkDuration(span) : null}>
          <span className="block truncate">
            {parts.map(({ verb, names, more, code }, index) => (
              <span key={verb}>
                {index === 0 ? null : " · "}
                {verb === "" ? null : `${verb} `}
                {names.map((name, at) => (
                  <span key={name}>
                    {at === 0 ? null : ", "}
                    <span className={code ? "font-mono text-line" : undefined}>{name}</span>
                  </span>
                ))}
                {more === 0 ? null : (
                  <span className="tabular-nums" data-quick-count="">
                    {` +${more}`}
                  </span>
                )}
              </span>
            ))}
          </span>
        </Headline>
      </DisclosureButton>
      {disclosure.open ? (
        <div
          // Opened in place: each of its calls a line of a tight list, under a rule in the Mate's
          // column.
          className={cn(
            "relative grid min-w-0 gap-1 pt-2.5 before:absolute before:top-1.5 before:bottom-0 before:-left-5.75 before:w-px before:bg-foreground/10",
            rises(disclosure.made),
          )}
          data-chat-detail
          data-quick-list
        >
          <ListedContext value>
            {lines.map((line) => (
              <ChatLineContext key={line.key} value={line.key}>
                {line.bubble}
              </ChatLineContext>
            ))}
          </ListedContext>
        </div>
      ) : null}
    </CallRow>
  );
}
