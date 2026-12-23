/**
 * What a finished run left, under its words: the work card of each change it was the first to leave
 * (`ChangeWorkCard`), a box for what else is the reader's to open or decide (a crew task ready to
 * land; apps to restart for a new value), a grey line with one mark for anything still wrong, a
 * part tile for each service it left running or created outside any change (`turnPartsOf`: a part
 * a change's card in the conversation draws is that card's alone), a plain grey line for a page it
 * checked that no card carries, and the pictures
 * the run took. Not
 * pills, not rows and not a log: a failure the run came back from, a retry and what its calls came
 * to are the work's, one press away. Each part follows the real thing: the change merged, the
 * service redeployed by a later run or stopped since (`runResult.logic.ts`, `runResultFacts.ts`).
 * Arriving while the person watched, it rises in once (T5).
 */
import { useImageIntent } from "~/assets/MateImages";
import { turnPartsOf, type TurnPartsRead } from "@t3tools/client-runtime/data/projections/work";
import type { TurnService } from "@t3tools/client-runtime/zerops/changeSites";
import { Atom } from "effect/reactivity";
import { AssetImage, ImageUnavailable } from "~/assets/AssetImage";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { ArrowUpRightIcon } from "lucide-react";
import {
  use,
  useContext,
  useEffect,
  useMemo,
  useState,
  type AnimationEvent,
  type CSSProperties,
  type ReactNode,
} from "react";

import { useAssetUrlStates, type AssetUrlState } from "../../assets/assetUrls";
import { formatDayAwareTimestamp } from "../../timestampFormat";
import { ChangeWorkCard } from "./ChangeWorkCard";
import { drawsChangeCard } from "./drawnWork";
import { FixAction } from "./FixAction";
import { RestartAction } from "./RestartAction";
import { useOpenReview } from "../../zerops/review";
import { ServiceBrowserLink, useLinkDestination } from "../ServiceBrowserLink";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { CrewTryIt } from "../zerops/crew/CrewTryIt";
import { ChangeSiteTiles } from "../zerops/addresses/ChangeSiteTiles";
import type { OutcomeModel } from "./conversation.logic";
import type { ExpandedImagePreview } from "./ExpandedImagePreview";
import {
  replyPictures,
  resultReading,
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
import { useAccountOrgId, useProjection } from "../../zerops/accountData";
import { publishStripFiles } from "./resultStripFiles";
import {
  TimelineChangesLeftCtx,
  TimelineRowCtx,
  type TimelineRowSharedState,
} from "./timelineContext";
import { useTimelineRowReading } from "./timelineRowReads";
import { useHeightKept } from "~/zerops/knownAtOnce";
import { TurnDesigns } from "../zerops/designs/app/TurnDesigns";
import { touchesDesigns } from "../zerops/designs/app/drawnFiles.logic";
import { isDesignPage } from "../zerops/designs/app/turnDesigns.logic";
import { useDesignOn } from "../zerops/designs/panel/useDesignOn";
import { useTurnThread } from "../zerops/designs/app/turnThread";

/** No files written, no pages looked at. */
const NO_PATHS: ReadonlyArray<string> = [];
import { Button, InlineButton } from "~/components/ui/button";
import { Dot } from "~/components/ui/dot";
import { PictureFrame } from "~/components/ui/picture-frame";
import { Separator } from "~/components/ui/separator";
import { Text } from "~/components/ui/text";
import { cn } from "~/lib/utils";
import type { TimestampFormat } from "@t3tools/contracts/settings";
import { NoteMark, WrongWords } from "./ConversationRows";
import { LineMark } from "./LineMark";
import { ANSWER_CARD, ANSWER_CARD_EDGE, TEXT_EDGE_OUT } from "./runTray";
import { PressWithSentence } from "../zerops/PressWithSentence";

type MateOfRun = ResultFacts["mate"];

/** Outside an account (a harness handing its facts) no runs report comes: nothing to wait for. */
const NO_PARTS = Atom.make<TurnPartsRead>({ parts: [], read: true });

/** A row's state after its title: "Dev server running · both checks passed". */
function rowSaid(row: ResultRow): string {
  return [row.words, row.checked].filter((part) => part != null).join(" · ");
}

/** Why a row is broken, or since when: the quieter line under its name and state. */
function rowWhy(row: ResultRow, timestampFormat: TimestampFormat): string | null {
  if (row.sub === null) return null;
  return row.sub.kind === "text"
    ? row.sub.text
    : `Since ${formatDayAwareTimestamp(row.sub.at, timestampFormat, Date.now(), "within")}`;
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

/**
 * What the run did that no box, card or part carries, a plain grey line: a page it checked, or a
 * step of it that did not work, why quieter under it.
 */
function RunsLine({ row }: { readonly row: ResultRow }) {
  const said = rowSaid(row);
  const why = row.sub?.kind === "text" ? row.sub.text : null;
  return (
    <Text
      className="flex min-w-0 items-start gap-2"
      data-result-row={row.group}
      render={<div />}
      variant="voice"
    >
      {/* A check that passed is green; one that did not finish or did not work rests grey. */}
      <LineMark>
        <Dot tone={row.tone === "ok" ? "success" : "neutral"} />
      </LineMark>
      <div className="min-w-0 flex-1">
        <p className="min-w-0 wrap-break-word">
          <span className="font-medium text-foreground">{row.title}</span>
          {said === "" ? null : ` · ${said}`}
          <OpenLink row={row} />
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

/**
 * The box: one thing that is the reader's to open or decide (a crew task to land, apps to restart),
 * with its one main press. A change is no box: it is its work card (`ChangeWorkCard`).
 */
function ResultBox({
  row,
  mate,
  picture,
}: {
  readonly row: ResultRow;
  readonly mate: MateOfRun;
  readonly picture: ReactNode;
}) {
  const openReview = useOpenReview();
  const { action, tryIt } = row;
  const standingInk =
    row.tone === "failed"
      ? "text-status-failed-text"
      : row.tone === "busy"
        ? "text-status-busy-text"
        : "text-muted-foreground";
  return (
    <div data-result-box={row.mark}>
      <div
        className={cn(
          "flex min-w-0 flex-wrap items-center gap-x-3.5 gap-y-3 py-3",
          picture !== null ? "px-3" : ANSWER_CARD_EDGE,
        )}
      >
        {picture}
        <div className="min-w-0 flex-[1_1_14rem]">
          <Text className="wrap-anywhere" render={<p />} variant="headline">
            {row.title}
          </Text>
          {row.words === null || row.words === "" ? null : (
            <Text className={standingInk} render={<p />} variant="remark">
              {row.words}
            </Text>
          )}
          {row.sub?.kind !== "text" ? null : (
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
              crewId={tryIt.crewId}
              environmentId={tryIt.environmentId}
              handle={tryIt.handle}
              title={row.title}
            />
          )}
          {action?.kind !== "review" ? null : (
            <PressWithSentence
              ariaLabel={`${action.label ?? "Review"} ${row.title}`}
              label={action.label ?? "Review"}
              sentence={action.sentence}
              size="sm"
              variant={action.label !== "View" ? "primary" : "secondary"}
              onClick={(event) => openReview(action.target, { from: event.currentTarget })}
            />
          )}
        </span>
      </div>
    </div>
  );
}

/**
 * Whether a row is a box: what is the reader's to open or decide (a crew task to review, a
 * restart). A change is its work card instead.
 */
function isBox(row: ResultRow): boolean {
  return (
    row.change === undefined && (row.action?.kind === "review" || row.action?.kind === "restart")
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
  compact,
}: {
  readonly compact: boolean;
  readonly picture: ResultPicture;
  readonly state: AssetUrlState;
  /** The pictures past the strip's last tile. */
  readonly more: number;
  /** Opens the viewer here; null where nothing here can be opened yet. */
  readonly onOpen: (() => void) | null;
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
  const pressless = onOpen === null || (unavailable && more === 0);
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
              aria-label={`${said}. Open ${more > 0 ? "the pictures" : "the picture"}`}
              className="block max-w-full shrink-0 cursor-zoom-in"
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
      <TooltipPopup side="bottom">{said}</TooltipPopup>
    </Tooltip>
  );
}

/** Where a picture is read from now: a check's own pixels, a file once its address is known. */
function pictureUrl(picture: ResultPicture, files: ResultFiles): string | null {
  const state = files.get(picture.kind === "check" ? picture.src : picture.path);
  if (state?._tag === "Success") return state.url;
  return picture.kind === "check" && !picture.src.startsWith("mate-asset:") ? picture.src : null;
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
            state={
              picture.kind === "file"
                ? (files.get(picture.path) ?? LOADING)
                : (files.get(picture.src) ??
                  (picture.src.startsWith("mate-asset:")
                    ? LOADING
                    : { _tag: "Success", url: picture.src }))
            }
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
  /** It stands under its task's heading: a change's card is that task's chapter's card. */
  readonly underTask?: boolean;
  /** Its chapter is an older one: a change's card stands folded to its one row. */
  readonly folded?: boolean;
  /** The person's request asked after it: a chat's change card minimises by itself. */
  readonly askedSince?: string | undefined;
  /**
   * Which of it to draw: what it says (inside the answer's card) or the work cards of the changes
   * it left (under the answer's card); absent, both.
   */
  readonly part?: "said" | "work";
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
  folded = false,
  askedSince,
  part,
}: Omit<TurnReportProps, "files"> & {
  /** The pictures' files; null where there is no workspace to read one from. */
  readonly files: ResultFiles | null;
}) {
  const read = useRunResultFacts(outcome);
  const now = facts ?? read;
  const rows = useMemo(() => resultRows(outcome, now), [now, outcome]);
  // What it left running or created outside any change, as parts: a part a change runs on is its
  // card's.
  const services = useMemo(
    () =>
      part === "work"
        ? []
        : rows.flatMap((row): ReadonlyArray<TurnService> =>
            row.service === undefined || row.change !== undefined || isBox(row) || isWrong(row)
              ? []
              : [
                  {
                    hostname: row.service,
                    url: row.url,
                    words: rowSaid(row),
                    busy: row.tone === "busy",
                    asleep: row.mark === "asleep",
                    ...(row.main === true ? { main: true as const } : {}),
                  },
                ],
          ),
    [part, rows],
  );
  // A part a change's card in the conversation draws is that card's alone: its own, and those of
  // the changes the conversation's other turns left.
  const left = use(TimelineChangesLeftCtx);
  const { cardsDrawn, own } = useMemo(() => {
    const ownChanges = rows.flatMap((row) =>
      row.change === undefined ? [] : [row.change.link.number],
    );
    return {
      cardsDrawn: [...new Set([...left, ...ownChanges])].toSorted((a, b) => a - b),
      own: ownChanges,
    };
  }, [left, rows]);
  const orgId = useAccountOrgId() ?? undefined;
  const { parts, read: partsRead } = useProjection(
    turnPartsOf,
    services.length === 0
      ? null
      : {
          orgId,
          projectId: now.mate?.projectId,
          groupId: now.mate?.groupId,
          services,
          changes: cardsDrawn,
          own,
        },
    NO_PARTS,
  );
  // Drawn before the facts it draws from are read, it would grow or shrink under the reader once
  // they come: the conversation is placed out of sight until they do (`resultReading`).
  const reading = resultReading(outcome, now, { drawn: services.length > 0, read: partsRead });
  // In the trial a report drawn here before holds its room, and the words do not wait for it.
  const room = useHeightKept(`report:${outcome.turnKey}:${part ?? ""}`, reading);
  useTimelineRowReading(reading && room.held === null);
  // The pictures the run took, once: none where its words show the ones the Mate chose, and only
  // the files the Mate looked at where the run left a change, whose card draws its site (`replyPictures`).
  const hasWorkspace = files !== null;
  // The Mate's own designs it drew or looked at stand in their own row, not as browser pictures.
  const designOn = useDesignOn();
  const designThread = useTurnThread();
  const wrote = outcome.wrote ?? NO_PATHS;
  const looked = useMemo(
    () => outcome.checks?.takes.map((take) => take.subject) ?? NO_PATHS,
    [outcome.checks],
  );
  const designs =
    designOn &&
    designThread !== null &&
    part !== "work" &&
    touchesDesigns(wrote, looked, outcome.drew);
  const pictures = useMemo(() => {
    if (wordsShowPictures || part === "work") return [];
    // A look at a design is the design row's, and so is the browser tool's shot of it.
    const all = resultPictures(outcome).filter(
      (picture) =>
        !designOn || !isDesignPage(picture.kind === "check" ? picture.page : (picture.look ?? "")),
    );
    return replyPictures(
      hasWorkspace ? all : all.filter((picture) => picture.kind === "check"),
      outcome,
      now,
      rows,
    );
  }, [designOn, hasWorkspace, now, outcome, part, rows, wordsShowPictures]);
  // What the result draws of them, for the work's steps to leave to it (`resultStripFiles`).
  const drawn = useMemo(() => stripShowsFiles(pictures), [pictures]);
  useEffect(() => {
    if (part !== "work") publishStripFiles(outcome.turnKey, drawn);
  }, [drawn, outcome.turnKey, part]);
  // Arriving while the person watched, it rises once and drops its rise as it ends: a part that
  // turns up later is simply there.
  const [rising, setRising] = useState(settling);
  // The cards its rows draw (`drawsChangeCard`): the answer its rows claim a change by.
  const works =
    part === "said"
      ? []
      : rows.filter((row) => row.change !== undefined && drawsChangeCard(row.change));
  const said = part === "work" ? [] : rows.filter((row) => row.change === undefined);
  const boxes = said.filter(isBox);
  const wrong = said.filter((row) => !isBox(row) && isWrong(row));
  const runs = said.filter((row) => !isBox(row) && !isWrong(row));
  // A run that left one change: a page it checked there is that card's, no line of its own.
  const oneChange = rows.filter((row) => row.change !== undefined).length === 1;
  const lines = (oneChange ? runs.filter((row) => row.url === null) : runs).filter(
    (row) => row.service === undefined,
  );
  if (room.held === 0) return null;
  if (room.held !== null)
    return (
      <div
        aria-busy="true"
        aria-label="What this run left"
        className="rounded-card border border-border/60"
        data-report-room=""
        style={{ height: room.held }}
      />
    );
  if (works.length === 0 && said.length === 0 && pictures.length === 0 && !designs) return null;
  const strip = (tiles?: number) => (
    <PictureStrip
      compact
      files={files ?? NO_FILES}
      onOpenImage={onOpenImage}
      pictures={pictures}
      {...(tiles === undefined ? {} : { tiles })}
    />
  );
  const cards =
    works.length === 0 ? null : (
      <div
        className={cn("grid grid-cols-1 gap-4", inCard || part === "work" ? null : "pt-1")}
        ref={part === "work" ? room.ref : undefined}
      >
        {works.map((row) =>
          row.change === undefined ? null : (
            <ChangeWorkCard
              askedSince={askedSince}
              change={row.change}
              folded={folded && underTask}
              key={row.key}
              mateProjectId={now.mate?.projectId}
            />
          ),
        )}
      </div>
    );
  if (part === "work") return cards;
  return (
    <section
      aria-label="What this run left"
      className={cn(
        "flex min-w-0 flex-col data-rising:animate-result-rise motion-reduce:data-rising:animate-run-fade",
        inCard ? null : "gap-2",
      )}
      // The pages a turn drew pass from the working card into the reply as they stand
      // (`DesignSheetsView`, `keptFrames`): they are not faded in a second time.
      data-rising={(rising && !designs) || undefined}
      data-turn-report
      ref={room.ref}
      onAnimationEnd={(event: AnimationEvent<HTMLElement>) => {
        if (event.target === event.currentTarget) setRising(false);
      }}
    >
      {(() => {
        const words = (
          <>
            {wrong.map((row) => (
              <WrongLine key={row.key} mate={now.mate} row={row} />
            ))}
            {parts.length === 0 ? null : (
              <div className="min-w-0" data-turn-parts="">
                <ChangeSiteTiles parts={parts} place="draft" />
              </div>
            )}
            {lines.map((row) => (
              <RunsLine key={row.key} row={row} />
            ))}
            {designs && designThread !== null ? (
              <div className="pt-1">
                <TurnDesigns
                  // Only the newest reply that drew a design offers what comes next for it.
                  followUps={outcome.later.designs ?? NO_PATHS}
                  looked={looked}
                  threadRef={designThread}
                  turnKey={outcome.turnKey}
                  wrote={wrote}
                  {...(outcome.drew === undefined ? {} : { drew: outcome.drew })}
                />
              </div>
            ) : null}
            {/* A picture with no box to carry it stands under the lines, on the words' edge. */}
            {pictures.length === 0 || boxes.length > 0 ? null : (
              <div className="pt-1">{strip()}</div>
            )}
          </>
        );
        const hasSaid =
          wrong.length > 0 ||
          parts.length > 0 ||
          lines.length > 0 ||
          designs ||
          (pictures.length > 0 && boxes.length === 0);
        // In the answer's card its lines stand on the card's inner edge, under the words.
        if (!inCard) return words;
        return hasSaid ? (
          <div className={cn(ANSWER_CARD_EDGE, "flex min-w-0 flex-col gap-2 pb-3.5")}>{words}</div>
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
              mate={now.mate}
              picture={index === 0 && pictures.length > 0 ? strip(1) : null}
              row={row}
            />
          </div>
        ));
        if (inCard) return slices;
        // The card reaches the column's edges, as the composer does; its words stand on the text
        // edge. It stands 24 px under the words, or 16 under a line said before it.
        return (
          <div
            className={cn(
              TEXT_EDGE_OUT,
              wrong.length > 0 || parts.length > 0 || lines.length > 0 ? "pt-2" : "pt-1",
            )}
          >
            <div className={ANSWER_CARD}>{slices}</div>
          </div>
        );
      })()}
      {cards === null ? null : <div className={TEXT_EDGE_OUT}>{cards}</div>}
    </section>
  );
}
