/**
 * What a finished run left, under its words: the conversation's one box for each change it made,
 * kept whatever became of it (the picture the run took of it, its preview while it is to review,
 * what happened to it unfolding under its line), and for what else is the reader's to open or
 * decide (a crew task ready to land; apps to restart for a new value), a grey line with one mark
 * for anything still wrong, a plain grey line for what runs where no box carries its way in, and the
 * pictures the run took where nothing else shows them. A healthy service says nothing beyond its
 * box's Preview. Not pills, not rows and not a log: a failure the run came back from, a retry and
 * what its calls came to are the work's, one press away. Each part follows the real thing: the
 * change merged, the service redeployed by a later run or stopped since (`runResult.logic.ts`,
 * `runResultFacts.ts`). Arriving while the person watched, it rises in once (T5).
 */
import { useImageIntent } from "~/assets/MateImages";
import { AssetImage, ImageUnavailable } from "~/assets/AssetImage";
import { changeHistory } from "@t3tools/client-runtime/zerops";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { ArrowUpRightIcon } from "lucide-react";
import {
  useContext,
  useEffect,
  useMemo,
  useState,
  type AnimationEvent,
  type CSSProperties,
  type MouseEventHandler,
  type ReactNode,
} from "react";

import { useAssetUrlStates, type AssetUrlState } from "../../assets/assetUrls";
import { formatDayAwareTimestamp } from "../../timestampFormat";
import { FixAction } from "./FixAction";
import { RestartAction } from "./RestartAction";
import { useOpenReview } from "../../zerops/review";
import { ServiceBrowserLink, useLinkDestination } from "../ServiceBrowserLink";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { CrewTryIt } from "../zerops/crew/CrewTryIt";
import type { OutcomeModel } from "./conversation.logic";
import type { ExpandedImagePreview } from "./ExpandedImagePreview";
import {
  resultPictures,
  stripShowsFiles,
  resultRows,
  tileRatio,
  type ResultFacts,
  type ResultPicture,
  type ResultRow,
  STRIP_TILES,
} from "./runResult.logic";
import { useRunResultFacts } from "./runResultFacts";
import { publishStripFiles } from "./resultStripFiles";
import { TimelineRowCtx, type TimelineRowSharedState } from "./timelineContext";
import { Button, InlineButton } from "~/components/ui/button";
import { Dot } from "~/components/ui/dot";
import { PictureFrame } from "~/components/ui/picture-frame";
import { Separator } from "~/components/ui/separator";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import { cn } from "~/lib/utils";
import type { TimestampFormat } from "@t3tools/contracts/settings";
import { NoteMark, WrongWords } from "./ConversationRows";
import { LineMark } from "./LineMark";
import { changeCardId, useReportAskOnScreen } from "../ask/askReveal";
import { ANSWER_CARD, ANSWER_CARD_EDGE, TEXT_EDGE_OUT } from "./runTray";
import { ChangeHistoryList } from "../zerops/system/ChangeHistoryList";
import { ChangeStatusLine } from "../zerops/system/ChangeStatusLine";
import { useChangeRecord } from "../zerops/review/reviewReads";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "~/components/ui/collapsible";
import { ActivityLine } from "../zerops/work/ActivityLine";
import { formatWorkTime } from "../zerops/work/workTime";

type MateOfRun = ResultFacts["mate"];

/** A row's state after its title: "Dev server running · 227b804 · both checks passed". */
function rowSaid(row: ResultRow): string {
  return [row.words, row.version, row.checked].filter((part) => part != null).join(" · ");
}

/** Why a row is broken, or since when: the quieter line under its name and state. */
function rowWhy(row: ResultRow, timestampFormat: TimestampFormat): string | null {
  if (row.sub === null) return null;
  return row.sub.kind === "text"
    ? row.sub.text
    : `Since ${formatDayAwareTimestamp(row.sub.at, timestampFormat)}`;
}

/** A row's way to what it runs: a quiet link at the line's end, or nothing where none opens. */
function OpenLink({
  row,
  separated = true,
}: {
  readonly row: ResultRow;
  readonly separated?: boolean;
}) {
  // A draft's address it checked opens what stands there now, or nothing (`useDraftAddresses`).
  const url = row.url ?? undefined;
  const address = useLinkDestination(url);
  if (address.href === undefined) return null;
  return (
    <>
      {separated ? " · " : null}
      <InlineButton
        aria-label={`Open ${row.title}`}
        render={
          <ServiceBrowserLink href={url} rel="noreferrer" showIndicator={false} target="_blank" />
        }
      >
        Open
        <ArrowUpRightIcon aria-hidden="true" className="ms-0.5" />
      </InlineButton>
    </>
  );
}

/**
 * Something still wrong, in the row's grammar: its mark, its name in weight and its state beside
 * it, what to do about it at the line's end; why, quieter, on its own line under them, however
 * long — never a sentence running on in the state's place.
 */
function WrongLine({ row, mate }: { readonly row: ResultRow; readonly mate: MateOfRun }) {
  const timeline = useContext(TimelineRowCtx) as TimelineRowSharedState | null;
  const said = rowSaid(row);
  const why = rowWhy(row, timeline?.timestampFormat ?? "locale");
  const fix = row.action?.kind === "fix" ? row.action.problem : null;
  return (
    <Text
      className="flex min-w-0 items-start gap-2"
      data-result-row={row.group}
      render={<div />}
      variant="voice"
    >
      {/* Broken wears the warning; something that only waits on the reader, its amber dot. */}
      {row.tone === "attention" ? (
        <LineMark>
          <Dot tone="warning" />
        </LineMark>
      ) : (
        <NoteMark />
      )}
      <div className="min-w-0 flex-1">
        <p className="flex min-w-0 flex-wrap items-baseline gap-x-2">
          <span className="min-w-0 wrap-break-word">
            <span className="font-medium text-foreground">{row.title}</span>
            {said === "" ? null : row.tone === "attention" ? (
              ` ${said}`
            ) : (
              <>
                {" "}
                <WrongWords>{said}</WrongWords>
              </>
            )}
          </span>
          {fix === null && row.url === null ? null : (
            <span className="ms-auto shrink-0">
              {fix === null ? null : <FixAction inline mate={mate} problem={fix} />}
              <OpenLink row={row} separated={fix !== null} />
            </span>
          )}
        </p>
        {why === null ? null : (
          <Text className="wrap-break-word" render={<p />} variant="remark">
            {why}
          </Text>
        )}
      </div>
    </Text>
  );
}

/** What runs because of the run, where no box carries its way in: a plain grey line. */
function RunsLine({ row }: { readonly row: ResultRow }) {
  const busy = row.tone === "busy";
  const said =
    busy && row.sub?.kind === "text" ? `${rowSaid(row)} · ${row.sub.text}` : rowSaid(row);
  return (
    <Text
      className="flex min-w-0 items-start gap-2"
      data-result-row={row.group}
      render={<p />}
      variant="voice"
    >
      {/* Its state as a colour: green runs, grey rests. A spinner marks work in progress. */}
      <LineMark>
        {busy ? (
          <span className="flex text-status-busy-text">
            <Spinner />
          </span>
        ) : (
          <Dot tone={row.tone === "ok" ? "success" : "neutral"} />
        )}
      </LineMark>
      <span className="min-w-0 wrap-break-word">
        <span className="font-medium text-foreground">{row.title}</span>
        {said === "" ? null : ` · ${said}`}
        <OpenLink row={row} />
      </span>
    </Text>
  );
}

/**
 * The box: one thing that is the reader's to open or decide, with its one main press. A change
 * carries the picture the run took of it and the way to its preview; nothing else is boxed.
 */
function ResultBox({
  row,
  mate,
  preview,
  picture,
  untitled = false,
  unfolded = false,
}: {
  readonly row: ResultRow;
  readonly mate: MateOfRun;
  /** The service that runs the change, for its Preview. */
  readonly preview: ResultRow | null;
  readonly picture: ReactNode;
  /** A task heading over it already names the work. */
  readonly untitled?: boolean;
  /** Its change's history stands unfolded from the start (a harness shows it so). */
  readonly unfolded?: boolean;
}) {
  const openReview = useOpenReview();
  const url = preview?.url ?? undefined;
  const address = useLinkDestination(url);
  const addressLabel =
    address.role === "draft"
      ? "Draft address"
      : address.role === "preview"
        ? "Preview"
        : "Open address";
  const { action, tryIt, change } = row;
  const target = action?.kind === "review" ? action.target : undefined;
  const changeTarget = target?.kind === "change" ? target : undefined;
  const cardId =
    change === undefined
      ? undefined
      : changeCardId({
          groupId: change.link.appId,
          repository: change.link.repo,
          number: change.link.number,
        });
  // Its history unfolds from the change's own record, read while the reader reaches for its line
  // or has it open.
  const [open, setOpen] = useState(unfolded);
  const [reaching, setReaching] = useState(false);
  const record = useChangeRecord(open || reaching ? (change?.link ?? null) : null);
  const history = useMemo(
    () =>
      change === undefined
        ? []
        : changeHistory(
            record === undefined ? change.history : { ...change.history, change: record },
          ),
    [change, record],
  );
  const unfolds = history.length > 0;
  const reach = (to: boolean) => (unfolds ? () => setReaching(to) : undefined);
  const hasState =
    change !== undefined && (change.activity !== undefined || change.summary?.phase !== "");
  const building = change?.activity?.tone === "busy" || change?.status.kind === "waiting";
  const inView = useReportAskOnScreen(
    changeTarget === undefined ? `box:${row.key}` : changeCardId(changeTarget),
  );
  const standingInk =
    row.tone === "failed"
      ? "text-status-failed-text"
      : row.tone === "busy"
        ? "text-status-busy-text"
        : "text-muted-foreground";
  return (
    <Collapsible
      data-change-card={cardId}
      data-result-box={row.mark}
      onOpenChange={setOpen}
      open={open}
      ref={inView}
    >
      <div
        className={cn(
          "flex min-w-0 flex-wrap items-center gap-x-3.5 gap-y-3 py-3",
          picture !== null ? "px-3" : ANSWER_CARD_EDGE,
        )}
      >
        {picture}
        <div
          className={cn("min-w-0", change === undefined ? "flex-[1_1_14rem]" : "flex-[1_1_8rem]")}
        >
          <Text
            className={change === undefined ? "wrap-anywhere" : "flex items-baseline gap-1"}
            render={<p />}
            variant="headline"
          >
            {change === undefined ? (
              row.title
            ) : (
              <>
                {untitled ? null : <span className="min-w-0 truncate">{change.title}</span>}
                {unfolds && !hasState ? (
                  <CollapsibleTrigger
                    aria-label={`History for ${change.numberLabel}`}
                    className="shrink-0 rounded-mark font-normal text-muted-foreground tabular-nums decoration-dotted underline-offset-4 hover:underline"
                    onBlur={reach(false)}
                    onFocus={reach(true)}
                    onPointerEnter={reach(true)}
                    onPointerLeave={reach(false)}
                  >
                    {change.numberLabel}
                  </CollapsibleTrigger>
                ) : (
                  <span className="shrink-0 font-normal text-muted-foreground tabular-nums">
                    {change.numberLabel}
                  </span>
                )}
              </>
            )}
          </Text>
          {change !== undefined && hasState ? (
            <Text
              onBlur={reach(false)}
              onFocus={reach(true)}
              onPointerEnter={reach(true)}
              onPointerLeave={reach(false)}
              render={<p />}
              variant="remark"
            >
              {change.activity === undefined ? (
                <ChangeStatusLine
                  status={change.status}
                  still
                  summary={change.summary}
                  unfolds={unfolds}
                />
              ) : unfolds ? (
                <CollapsibleTrigger className="max-w-full rounded-mark decoration-dotted underline-offset-4 hover:underline">
                  <ActivityLine activity={change.activity} />
                </CollapsibleTrigger>
              ) : (
                <ActivityLine activity={change.activity} />
              )}
            </Text>
          ) : change !== undefined || row.words === null || row.words === "" ? null : (
            <Text className={standingInk} render={<p />} variant="remark">
              {row.words}
            </Text>
          )}
          {change !== undefined || row.sub?.kind !== "text" ? null : (
            <Text render={<p />} variant="remark">
              {row.sub.text}
            </Text>
          )}
        </div>
        <span className="ms-auto flex shrink-0 items-center gap-2">
          {action?.kind === "fix" ? <FixAction mate={mate} problem={action.problem} /> : null}
          {action?.kind === "restart" ? <RestartAction services={action.services} /> : null}
          {tryIt === undefined ? null : (
            <CrewTryIt
              environmentId={tryIt.environmentId}
              handle={tryIt.handle}
              title={row.title}
            />
          )}
          {building || address.href === undefined ? null : (
            <Button
              render={
                <ServiceBrowserLink
                  href={url}
                  rel="noreferrer"
                  showIndicator={false}
                  target="_blank"
                />
              }
              size="sm"
              variant="secondary"
            >
              {addressLabel}
              <ArrowUpRightIcon aria-hidden="true" />
            </Button>
          )}
          {action?.kind !== "review" ? null : (
            <Button
              aria-label={`${action.label ?? "Review"} ${row.title}`}
              size="sm"
              variant={action.label === "View" ? "secondary" : "primary"}
              onClick={(event) => openReview(action.target, { from: event.currentTarget })}
            >
              {action.label ?? "Review"}
            </Button>
          )}
        </span>
      </div>
      {!unfolds ? null : (
        <CollapsiblePanel>
          <div className={cn("pb-3", picture !== null ? "px-3" : ANSWER_CARD_EDGE)}>
            <ChangeHistoryList steps={history} timeOf={(at) => formatWorkTime(at)} />
          </div>
        </CollapsiblePanel>
      )}
    </Collapsible>
  );
}

/**
 * Whether a row is a box: a change, which keeps its box for its whole life, or what is the
 * reader's to open or decide (a crew task to review, a restart).
 */
function isBox(row: ResultRow): boolean {
  return (
    row.change !== undefined || row.action?.kind === "review" || row.action?.kind === "restart"
  );
}

/** Whether a row says something is still wrong: broken, not done, a check that did not finish. */
function isWrong(row: ResultRow): boolean {
  return row.group === "broken" || row.tone === "failed" || row.tone === "attention";
}

/** The pictures' files, by path: as the workspace read them, or as a harness gives them. */
export type ResultFiles = ReadonlyMap<string, AssetUrlState>;

const LOADING: AssetUrlState = { _tag: "Loading" };
const NO_FILES: ResultFiles = new Map();

/**
 * One picture of the strip, in its tile: the picture whole, in its own shape
 * at the strip's one height — a phone's screenshot narrow, a desktop's wide —
 * and, past what a tile can hold, its top (`tileRatio`). The shape is known
 * before the bytes: a check's from the check, a file's from the size the
 * workspace read off its header with its address, else as it loads. While
 * its file is read, a quiet tile in a desktop's room; a file that is gone
 * keeps that room and says why. The last tile of a run with more says
 * how many more over its picture.
 */
/**
 * A tile: one height for every tile, each as wide as its picture's own shape makes it, set from its
 * first frame (`tileRatio`): the kit's picture frame, unpainted while its file is read, so nothing
 * under the strip moves when the picture comes or never does; red when the page's check stayed
 * failed. Under a service's row, what its checks took: the open card's thumbnails' 80 px.
 */
const TILE_CLASS_NAME = "h-24 max-w-full flex-none";
const TILE_COMPACT_CLASS_NAME = "h-20 max-w-full flex-none";

function PictureTile({
  picture,
  state,
  more,
  onOpen,
  opensPreview = false,
  compact,
}: {
  readonly compact: boolean;
  readonly picture: ResultPicture;
  readonly state: AssetUrlState;
  /** The pictures past the strip's last tile. */
  readonly more: number;
  readonly onOpen: MouseEventHandler<HTMLButtonElement> | null;
  readonly opensPreview?: boolean;
}) {
  const intent = useImageIntent(state._tag === "Success" ? state.url : undefined);
  // Its picture could not be shown, and why, as the picture said it (`AssetImage`).
  const [unread, setUnread] = useState<{ readonly url: string; readonly reason?: string }>();
  const failedUrl = unread?.url;
  const unavailable =
    state._tag === "Failure" || (state._tag === "Success" && failedUrl === state.url);
  const status = unavailable ? "unavailable" : state._tag === "Success" ? "ready" : "loading";
  const reason =
    state._tag === "Failure"
      ? state.reason
      : unread !== undefined && state._tag === "Success" && unread.url === state.url
        ? unread.reason
        : undefined;
  const said =
    (more > 0 ? `${picture.label}, and ${more} more` : picture.label) +
    (unavailable ? `. Image unavailable${reason ? ` · ${reason}` : ""}` : "");
  const failed = (picture.kind === "check" && picture.failed) || undefined;
  const size =
    picture.kind === "file"
      ? (picture.dimensions ?? (state._tag === "Success" ? state.imageDimensions : undefined))
      : undefined;
  const known = picture.kind === "check" ? picture.ratio : size ? size.width / size.height : null;
  // A legacy file without dimensions keeps its reserved shape after decode.
  const shape: CSSProperties = { aspectRatio: tileRatio(known) };
  const content = (
    <>
      {unavailable ? (
        // The count stands alone over a picture that cannot be shown: its words never sit
        // under it (Rhea's imported run printed "+9" over "Image unavailable").
        more > 0 ? null : (
          <ImageUnavailable className="size-full" reason={reason} />
        )
      ) : state._tag === "Success" ? (
        <AssetImage
          alt=""
          className="block size-full object-cover object-top"
          width={size?.width}
          height={size?.height}
          src={state.url}
          onError={() => setUnread({ url: state.url })}
          onUnavailable={(why) => setUnread({ url: state.url, ...(why ? { reason: why } : {}) })}
        />
      ) : null}
      {/* The last tile of a run with more: how many more, over its picture sunk into the tray. */}
      {more > 0 ? (
        <span className="absolute inset-0 flex items-center justify-center bg-run-tray/72 text-body font-medium tabular-nums text-foreground in-data-[result-picture=unavailable]:inset-auto in-data-[result-picture=unavailable]:right-1 in-data-[result-picture=unavailable]:bottom-1 in-data-[result-picture=unavailable]:rounded-mark in-data-[result-picture=unavailable]:px-1">
          +{more}
        </span>
      ) : null}
    </>
  );
  const pressless = onOpen === null || (!opensPreview && unavailable && more === 0);
  const openLabel = opensPreview
    ? "Open Preview in Work"
    : `Open ${more > 0 ? "the pictures" : "the picture"}`;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          pressless ? (
            <PictureFrame
              aria-label={said}
              className={compact ? TILE_COMPACT_CLASS_NAME : TILE_CLASS_NAME}
              data-result-picture={status}
              role="img"
              style={shape}
              tone={failed ? "failed" : "default"}
              waiting={status === "loading"}
            />
          ) : (
            // The tile is the press's content: its corners, edge and fill are the picture's.
            <Button
              aria-label={`${said}. ${openLabel}`}
              className={cn("block max-w-full shrink-0", !opensPreview && "cursor-zoom-in")}
              {...intent}
              onClick={onOpen}
              variant="bare"
            />
          )
        }
      >
        {pressless ? (
          content
        ) : (
          <PictureFrame
            className={compact ? TILE_COMPACT_CLASS_NAME : TILE_CLASS_NAME}
            data-result-picture={status}
            style={shape}
            tone={failed ? "failed" : "default"}
            waiting={status === "loading"}
          >
            {content}
          </PictureFrame>
        )}
      </TooltipTrigger>
      <TooltipPopup side="bottom">{opensPreview ? openLabel : said}</TooltipPopup>
    </Tooltip>
  );
}

/** Where a picture is read from now: a check's own pixels, a file once its address is known. */
function pictureUrl(picture: ResultPicture, files: ResultFiles): string | null {
  const state = files.get(picture.kind === "check" ? picture.src : picture.path);
  if (state?._tag === "Success") return state.url;
  return picture.kind === "check" && !picture.src.startsWith("mate-asset:") ? picture.src : null;
}

function pictureFile(picture: ResultPicture, files: ResultFiles): AssetUrlState {
  if (picture.kind === "file") return files.get(picture.path) ?? LOADING;
  return (
    files.get(picture.src) ??
    (picture.src.startsWith("mate-asset:") ? LOADING : { _tag: "Success", url: picture.src })
  );
}

/**
 * The run's pictures as one strip under its rows (the owner, 2026-09-29: "if
 * anything it should show the screenshots"): six uniform tiles at most, in
 * the order they were taken. A click opens the viewer on every one of them,
 * from the one clicked; the last tile of a run with more opens it there, on
 * its way to the rest.
 */
function PictureStrip({
  pictures,
  files,
  onOpenImage,
  compact = false,
  tiles = STRIP_TILES,
}: {
  readonly compact?: boolean;
  /** The most tiles it draws: the last one of more says how many more. A box's picture is one. */
  readonly tiles?: number;
  readonly pictures: ReadonlyArray<ResultPicture>;
  readonly files: ResultFiles;
  readonly onOpenImage: (preview: ExpandedImagePreview) => void;
}) {
  const shown = pictures.slice(0, tiles);
  const more = pictures.length - shown.length;
  const viewable = pictures.flatMap((picture, at) => {
    const src = pictureUrl(picture, files);
    return src === null ? [] : [{ at, src, name: picture.label }];
  });
  // Opens the viewer on the first picture it can show among those a tile
  // stands for: the last tile of a run with more reaches the rest while its
  // own picture is still read.
  const opener = (from: number, reach: number): (() => void) | null => {
    const start = viewable.findIndex(({ at }) => at >= from && at < from + reach);
    return start < 0
      ? null
      : () =>
          onOpenImage({ images: viewable.map(({ src, name }) => ({ src, name })), index: start });
  };
  return (
    <div className="flex flex-wrap gap-2" data-result-strip>
      {shown.map((picture, index) => {
        const last = index === shown.length - 1 && more > 0;
        return (
          <PictureTile
            key={picture.key}
            compact={compact}
            more={last ? more : 0}
            onOpen={opener(index, last ? pictures.length - index : 1)}
            picture={picture}
            state={pictureFile(picture, files)}
          />
        );
      })}
    </div>
  );
}

type TurnReportProps = {
  readonly outcome: OutcomeModel;
  readonly onOpenImage: (preview: ExpandedImagePreview) => void;
  /** The person watched the turn run: its result rises in, once. */
  readonly settling?: boolean;
  /** What is true now outside the run, where it is not read from the app (a harness). */
  readonly facts?: ResultFacts;
  /** The pictures' files, where they are not read from the app's workspace (a harness). */
  readonly files?: ResultFiles;
  /** The words above show the pictures the Mate chose: the result draws none of its own. */
  readonly wordsShowPictures?: boolean;
  /**
   * It stands inside the answer's card: its lines take the card's inner edge, and a box is the
   * card's foot under a rule, never a second card in it.
   */
  readonly inCard?: boolean;
  /**
   * It stands under its task's heading, which names the work: a change's box is one line, its
   * number and where it stands, never the title a second time.
   */
  readonly underTask?: boolean;
  /** Each change's history stands unfolded from the start (a harness shows it so). */
  readonly unfolded?: boolean;
};

export function TurnReport(props: TurnReportProps) {
  const timeline = useContext(TimelineRowCtx) as TimelineRowSharedState | null;
  const threadRef = timeline?.threadRef ?? null;
  // Outside a conversation there is no workspace to read a file from: only
  // what the checks took stands.
  if (props.files !== undefined || threadRef === null) {
    return <Report {...props} files={props.files ?? null} />;
  }
  return (
    <WorkspaceReport
      {...props}
      environmentId={threadRef.environmentId}
      threadId={threadRef.threadId}
    />
  );
}

/** The result, its pictures' files read from the conversation's workspace. */
function WorkspaceReport({
  environmentId,
  threadId,
  ...props
}: TurnReportProps & {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
}) {
  const paths = useMemo(
    () =>
      resultPictures(props.outcome).flatMap((picture) =>
        picture.kind === "file"
          ? [picture.path]
          : picture.src.startsWith("mate-asset:")
            ? [picture.src]
            : [],
      ),
    [props.outcome],
  );
  const resources = useMemo(
    () => paths.map((path) => ({ _tag: "workspace-file" as const, threadId, path })),
    [paths, threadId],
  );
  const read = useAssetUrlStates(environmentId, resources);
  const files = useMemo<ResultFiles>(
    () => new Map(paths.map((path, index) => [path, read[index] ?? LOADING])),
    [paths, read],
  );
  return <Report {...props} files={files} />;
}

function Report({
  outcome,
  onOpenImage,
  settling = false,
  facts,
  files,
  wordsShowPictures = false,
  inCard = false,
  underTask = false,
  unfolded = false,
}: Omit<TurnReportProps, "files"> & {
  /** The pictures' files; null where there is no workspace to read one from. */
  readonly files: ResultFiles | null;
}) {
  const read = useRunResultFacts(outcome);
  const openReview = useOpenReview();
  const now = facts ?? read;
  const rows = useMemo(() => resultRows(outcome, now), [now, outcome]);
  // The pictures the run took, once: none where its words show the ones the Mate chose.
  const hasWorkspace = files !== null;
  const pictures = useMemo(() => {
    if (wordsShowPictures) return [];
    const all = resultPictures(outcome);
    return hasWorkspace ? all : all.filter((picture) => picture.kind === "check");
  }, [hasWorkspace, outcome, wordsShowPictures]);
  // What the result draws of them, for the work's steps to leave to it (`resultStripFiles`).
  const drawn = useMemo(() => stripShowsFiles(pictures), [pictures]);
  useEffect(() => publishStripFiles(outcome.turnKey, drawn), [drawn, outcome.turnKey]);
  // Arriving while the person watched, it rises once and drops its rise as it ends: a part that
  // turns up later is simply there.
  const [rising, setRising] = useState(settling);
  const boxes = rows.filter(isBox);
  const wrong = rows.filter((row) => !isBox(row) && isWrong(row));
  const runs = rows.filter((row) => !isBox(row) && !isWrong(row));
  // Only a run with one change can give its picture and running service to that change.
  const changes = boxes.filter((row) => row.change !== undefined);
  const changeBox = changes.length === 1 ? changes[0] : undefined;
  const action = changeBox?.action;
  const previewTarget =
    action?.kind === "review" && action.target.kind === "change" ? action.target : undefined;
  const workPicture = previewTarget === undefined ? undefined : pictures[0];
  const otherPictures = workPicture === undefined ? pictures : pictures.slice(1);
  const preview =
    changeBox?.change === undefined ||
    changeBox.change.status.kind === "arrived" ||
    changeBox.change.status.kind === "live"
      ? null
      : (runs.find((row) => row.url !== null) ?? null);
  const picturesUnderLines =
    otherPictures.length > 0 && (boxes.length === 0 || workPicture !== undefined);
  const lines = runs.filter((row) => row !== preview);
  if (rows.length === 0 && pictures.length === 0) return null;
  const strip = (tiles?: number) => (
    <PictureStrip
      compact
      files={files ?? NO_FILES}
      onOpenImage={onOpenImage}
      pictures={otherPictures}
      {...(tiles === undefined ? {} : { tiles })}
    />
  );
  return (
    <section
      aria-label="What this run left"
      className={cn(
        "flex min-w-0 flex-col data-rising:animate-result-rise motion-reduce:data-rising:animate-run-fade",
        inCard ? null : "gap-2",
      )}
      data-rising={rising || undefined}
      data-turn-report
      onAnimationEnd={(event: AnimationEvent<HTMLElement>) => {
        if (event.target === event.currentTarget) setRising(false);
      }}
    >
      {(() => {
        const said = (
          <>
            {wrong.map((row) => (
              <WrongLine key={row.key} mate={now.mate} row={row} />
            ))}
            {lines.map((row) => (
              <RunsLine key={row.key} row={row} />
            ))}
            {/* A picture with no box to carry it stands under the lines, on the words' edge. */}
            {!picturesUnderLines ? null : (
              <div className="pt-1">
                {strip(workPicture === undefined ? undefined : STRIP_TILES - 1)}
              </div>
            )}
          </>
        );
        const hasSaid = wrong.length > 0 || lines.length > 0 || picturesUnderLines;
        // In the answer's card its lines stand on the card's inner edge, under the words.
        if (!inCard) return said;
        return hasSaid ? (
          <div className={cn(ANSWER_CARD_EDGE, "flex min-w-0 flex-col gap-2 pb-3.5")}>{said}</div>
        ) : null;
      })()}
      {(() => {
        if (boxes.length === 0) return null;
        // Each box is a slice of one card, under a rule: the answer's card as its foot, or a card
        // of the same ground where the turn left no words to stand under.
        const slices = boxes.map((row, index) => (
          <div key={row.key}>
            {inCard || index > 0 ? <Separator /> : null}
            <ResultBox
              untitled={underTask}
              unfolded={unfolded}
              mate={now.mate}
              picture={
                row === changeBox && workPicture !== undefined && previewTarget !== undefined ? (
                  <PictureTile
                    compact
                    more={0}
                    onOpen={(event) =>
                      openReview(previewTarget, { from: event.currentTarget, openPreview: true })
                    }
                    opensPreview
                    picture={workPicture}
                    state={pictureFile(workPicture, files ?? NO_FILES)}
                  />
                ) : workPicture === undefined && index === 0 && pictures.length > 0 ? (
                  strip(1)
                ) : null
              }
              preview={row === changeBox ? preview : null}
              row={row}
            />
          </div>
        ));
        if (inCard) return slices;
        // The card reaches the column's edges, as the composer does; its words stand on the text
        // edge. It stands 24 px under the words, or 16 under a line said before it.
        return (
          <div
            className={cn(TEXT_EDGE_OUT, wrong.length > 0 || lines.length > 0 ? "pt-2" : "pt-1")}
          >
            <div className={ANSWER_CARD}>{slices}</div>
          </div>
        );
      })()}
    </section>
  );
}
