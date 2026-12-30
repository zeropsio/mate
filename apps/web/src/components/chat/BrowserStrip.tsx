/**
 * One block per stretch for its browser checks, with the browser itself as
 * the centrepiece: the page in the frame of the device it is checked on — a
 * browser window, a tablet, a phone — streaming while a check runs and
 * holding the take after it. Beside it, what is being checked, on what, and a
 * frame per take; a take picked there takes the stage. Every take keeps its
 * own frame — a retake is a new frame, never a replaced one — and a failed
 * take keeps its frame outlined red, saying why. Fixed height from the first
 * check on: the stage and the takes change inside it, the block never grows.
 *
 * A take the Mate screenshot has its picture. One it did not, the frame
 * draws what it read of the page in the picture's place — the page itself as
 * a wireframe, else what it asked of the page with the answers, else what its
 * errors, console and requests came to — never an empty box (the owner,
 * 2026-09-27: "show the structure output or mock in the space where the
 * window would have been").
 */
import { countWords } from "@t3tools/shared/listWords";
import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import {
  browserCheckCaption,
  browserChecks,
  type BrowserChecks,
  type BrowserTakeState,
  browserPageWords,
  type ZeropsOperation,
} from "@t3tools/client-runtime/zerops/model";
import { frameImageSrc } from "@t3tools/client-runtime/zerops/browserStream";
import { CheckIcon, CodeXmlIcon, MinusIcon, RotateCcwIcon, XIcon } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { mateImageSource } from "@t3tools/client-runtime/data/mateImage";
import { useImageIntent } from "~/assets/MateImages";
import { AssetImage, ImageUnavailable } from "~/assets/AssetImage";

import { cn } from "~/lib/utils";
import { useRightPanelStore } from "../../rightPanelStore";
import { useMateBrowserCallFrame } from "../../zerops/browserStreamLinks";
import { Badge } from "../ui/badge";
import { Card } from "../ui/card";
import { Dot } from "../ui/dot";
import { Row } from "../ui/row";
import { Skeleton } from "../ui/skeleton";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import {
  browserCheckDevice,
  browserCheckFailure,
  formatWorkDuration,
  TAKE_ASPECT,
  type BrowserDevice,
  type BrowserStripModel,
} from "./conversation.logic";
import { usePanelDraws } from "./conversationWatch";
import type { ExpandedImagePreview } from "./ExpandedImagePreview";
import { CheckRead } from "./CheckRead";
import { useNearViewport } from "../../hooks/useNearViewport";
import { useDecodedFrame, useTakeThumbnail } from "./takeThumbnail";
import { followScrollTo } from "~/lib/followScroll";
import { Button } from "~/components/ui/button";
import { PictureFrame } from "~/components/ui/picture-frame";
import { Text } from "~/components/ui/text";

const DEVICE_WORD: Record<BrowserDevice, string> = {
  desktop: "Desktop",
  tablet: "Tablet",
  phone: "Phone",
};

/**
 * Each device's frame on the stage, all the stage's height: its shape carries
 * the device. A narrow column gives the frame the width left under the
 * caption; a wide one keeps it beside the takes.
 */
const FRAME_WIDTH: Record<BrowserDevice, string> = {
  desktop: "w-full @xl/strip:w-96",
  tablet: "w-36 @xl/strip:w-50",
  phone: "w-24 @xl/strip:w-32",
};

/** The frame's corner and bezel; its screen's corner runs parallel inside the bezel. */
const FRAME_SHAPE: Record<BrowserDevice, string> = {
  desktop: "rounded-card",
  tablet: "rounded-sheet p-1.5",
  phone: "rounded-sheet p-1",
};

const SCREEN_CLASS: Record<BrowserDevice, string> = {
  desktop: "rounded-b-card",
  tablet: "rounded-control",
  phone: "rounded-card",
};

/**
 * A take's frame, by how it ended: a failure red, a failure the same page
 * passed later amber — a retry, as the heading and the report count it. One
 * that did not finish is neutral: it neither passed nor failed.
 */
const TAKE_FRAME: Record<BrowserTakeState, string> = {
  running: "border-status-busy border-dashed",
  passed: "border-border",
  retried: "border-status-attention",
  failed: "border-status-failed",
  unfinished: "border-border",
  "not-known": "border-border",
};

/** A take's thumbnail in the list of takes, in its device's shape. */
const TAKE_CLASS: Record<BrowserDevice, string> = {
  desktop: "w-13 rounded-mark",
  tablet: "w-6 rounded-mark",
  phone: "w-4 rounded-mark",
};

function checkDuration(check: ZeropsOperation): string | null {
  if (check.settledAt === undefined) return null;
  const ms = Date.parse(check.settledAt) - Date.parse(check.anchorAt);
  return Number.isFinite(ms) ? formatWorkDuration(ms) : null;
}

/**
 * What a structure check found, in words: "no errors", "2 errors · 1 failed
 * request" — nothing for a check that never read them.
 */
function takeFindings(check: ZeropsOperation): string | null {
  const summary = check.browserSummary;
  if (summary === undefined || summary.unfinished === true) return null;
  const errors = summary.errorCount;
  const requests = summary.failedRequestCount;
  if (errors === 0 && requests === 0) return "no errors";
  return [
    errors > 0 ? countWords(errors, "error", "errors") : null,
    requests > 0 ? countWords(requests, "failed request", "failed requests") : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** A take's picture, its content cropped in when the page is mostly empty. */
function takeSource(src: string | undefined, threadRef: ScopedThreadRef | null) {
  return src?.startsWith("mate-asset:") && threadRef
    ? mateImageSource({
        environmentId: threadRef.environmentId,
        resource: { _tag: "media-file", threadId: threadRef.threadId, path: src },
      })
    : src;
}
function TakeThumbnail({ src, aspect }: { readonly src: string; readonly aspect: number }) {
  return src.startsWith("mate-image:") ? (
    <AssetImage
      src={src}
      alt=""
      className="block size-full object-cover object-top"
      style={{ width: "100%", height: "100%" }}
    />
  ) : (
    <LocalTakeThumbnail src={src} aspect={aspect} />
  );
}
// The takes' pictures load eagerly: each waits for its place itself (`useNearViewport`) or is a
// frame already in hand, and a picture left waiting by `loading="lazy"` is an observer of the
// browser's that costs every animation on the page a main-thread frame per tick.
// A take whose picture does not load shows the failed picture's mark in its frame, never the frame
// left empty as if the picture were still coming.
function LocalTakeThumbnail({ src, aspect }: { readonly src: string; readonly aspect: number }) {
  const { ref, near } = useNearViewport<HTMLImageElement>();
  const thumbnail = useTakeThumbnail(near ? src : undefined, aspect);
  const [unshown, setUnshown] = useState<string>();
  if (thumbnail !== undefined && unshown === thumbnail)
    return <ImageUnavailable className="size-full" reason="The screenshot couldn't load." />;
  return (
    <img
      ref={ref}
      loading="eager"
      decoding="async"
      alt=""
      className="block size-full object-cover object-top"
      onError={() => setUnshown(thumbnail)}
      src={thumbnail}
    />
  );
}

export function BrowserStrip({
  strip,
  environmentId,
  threadRef,
  onOpenImage,
  bare = false,
}: {
  readonly strip: BrowserStripModel;
  readonly environmentId: EnvironmentId | null;
  readonly threadRef: ScopedThreadRef | null;
  readonly onOpenImage: (preview: ExpandedImagePreview) => void;
  /** Drawn in a surface of its own, or bare inside the Mate at work's tray. */
  readonly bare?: boolean;
}) {
  const intent = useImageIntent();
  const drawsBrowser = usePanelDraws({ kind: "browser" });
  const latest = strip.checks.at(-1)!;
  const running = latest.phase === "running";
  // A picked take holds the stage until a new check starts.
  const [pickedKey, setPickedKey] = useState<string | null>(null);
  const picked = running
    ? undefined
    : strip.checks.find((check) => check.key === pickedKey && check !== latest);
  const read = useMateBrowserCallFrame(
    environmentId,
    latest.callIds.length === 1 ? latest.callIds[0]! : null,
    running,
    threadRef?.threadId ?? null,
  );
  const liveFrame = read.freshness === "live" ? read.frame : null;
  // Settled, the stage holds the newest take with a page to show — its
  // picture, else what it read of the page — else the newest take.
  const onStage =
    picked ??
    (running
      ? latest
      : (strip.checks.findLast((check) => check.screenshot || check.browserRead) ?? latest));
  const device = browserCheckDevice(onStage);
  const stageSrc =
    onStage === latest && running
      ? liveFrame
        ? frameImageSrc(liveFrame)
        : undefined
      : takeSource(onStage.screenshot?.src, threadRef);
  // A settled take with no picture: what it read stands in the picture's place.
  const readOnStage = stageSrc === undefined && onStage.phase !== "running";
  const staged = running || stageSrc !== undefined || readOnStage;
  const caption = browserCheckCaption(onStage);
  const checks = browserChecks(strip.checks);
  const stageState = checks.stateOf(onStage);
  const failedOnStage = stageState === "failed";

  const filmRef = useRef<HTMLDivElement>(null);
  const shownFramesRef = useRef(0);
  const frames = strip.checks.length;
  useLayoutEffect(() => {
    // The newest take is last; keep it in view as takes arrive.
    if (shownFramesRef.current === frames) return;
    shownFramesRef.current = frames;
    setPickedKey(null);
    const film = filmRef.current;
    if (film) followScrollTo(film, film.scrollHeight);
  });

  const shots = strip.checks.flatMap((check) =>
    check.screenshot
      ? [
          {
            key: check.key,
            src: takeSource(check.screenshot.src, threadRef)!,
            name: browserCheckCaption(check),
          },
        ]
      : [],
  );
  const openShot = (key: string) => {
    const index = shots.findIndex((shot) => shot.key === key);
    if (index < 0) return;
    onOpenImage({ images: shots.map(({ src, name }) => ({ src, name })), index });
  };
  const openPanel = () => {
    if (threadRef !== null) useRightPanelStore.getState().open(threadRef, "browser");
  };
  const live = onStage === latest && running;
  const liveSrc = useDecodedFrame(live ? stageSrc : undefined);
  const onStageClick = () => {
    if (live) openPanel();
    else openShot(onStage.key);
  };

  const heading = running
    ? `Checking ${browserPageWords(caption)}`
    : frames === 1
      ? failedOnStage
        ? `${browserPageWords(caption)} failed`
        : strip.unfinished > 0
          ? `${browserPageWords(caption)} not finished`
          : `Checked ${browserPageWords(caption)}`
      : [
          countWords(frames, "check", "checks"),
          strip.failures > 0 ? countWords(strip.failures, "failed", "failed") : null,
          strip.unfinished > 0
            ? countWords(strip.unfinished, "not finished", "not finished")
            : null,
          checks.allPassed ? "all passed" : null,
        ]
          .filter(Boolean)
          .join(" · ");
  const viewport = onStage.viewport;
  const duration = checkDuration(onStage);
  const facts = [
    onStage.deviceName ?? DEVICE_WORD[device],
    viewport && onStage.deviceName === undefined ? `${viewport.width}×${viewport.height}` : null,
    frames > 1 && !running ? caption : null,
    readOnStage && stageState === "passed" ? takeFindings(onStage) : null,
    duration,
  ]
    .filter(Boolean)
    .join(" · ");

  const frameLook = cn(
    "relative flex min-h-0 flex-1 flex-col overflow-hidden border border-border bg-card",
    FRAME_SHAPE[device],
    stageState === "failed" && "border-status-failed",
    stageState === "retried" && "border-status-attention",
  );
  const frameBody = (
    <>
      {device === "desktop" ? (
        <span className="flex h-6 shrink-0 items-center gap-1 border-border border-b px-2">
          <span className="size-1.5 rounded-full bg-muted-foreground/30" />
          <span className="size-1.5 rounded-full bg-muted-foreground/30" />
          <span className="size-1.5 rounded-full bg-muted-foreground/30" />
          <span className="ms-2 min-w-0 flex-1 truncate rounded-mark bg-foreground/8 px-2 text-start text-muted-foreground text-caption leading-4">
            {caption}
          </span>
        </span>
      ) : null}
      <span
        className={cn(
          "relative block min-h-0 flex-1 overflow-hidden bg-background",
          SCREEN_CLASS[device],
        )}
      >
        {readOnStage ? (
          <CheckRead
            failure={stageState === "failed" ? browserCheckFailure(onStage) : null}
            findings={takeFindings(onStage)}
            read={onStage.browserRead}
          />
        ) : live && liveSrc !== undefined ? (
          <img
            loading="eager"
            alt=""
            className="block size-full object-cover object-top"
            src={liveSrc}
          />
        ) : stageSrc && !live ? (
          <TakeThumbnail aspect={TAKE_ASPECT[device]} src={stageSrc} />
        ) : (
          <Text
            className="flex size-full items-center justify-center px-3 text-center"
            variant="remark"
          >
            Opening the page…
          </Text>
        )}
      </span>
      {running && onStage === latest ? (
        // Live is busy, never failure: the blue its take pulses in the
        // list. A hairline, not a shadow, keeps it off the page under it.
        <span className="absolute end-2 bottom-2 inline-flex rounded-full border border-border/60 bg-background/90 px-2 font-medium text-foreground text-caption leading-5">
          <Badge dot tone="info">
            Live
          </Badge>
        </span>
      ) : null}
    </>
  );

  // The strip's own lines: on the run card's well, or bare where its parent draws one.
  const body = (
    <div className="flex size-full min-w-0 flex-col-reverse gap-2 @xl/strip:flex-row @xl/strip:gap-4">
      {staged ? (
        // The frame's room on the stage, in its device's width; the frame fills it.
        <div
          className={cn(
            "flex min-h-0 flex-1 shrink-0 flex-col self-center @xl/strip:h-66 @xl/strip:flex-none",
            FRAME_WIDTH[device],
          )}
        >
          {readOnStage ? (
            // What it read has nothing to open: a frame, not a button.
            <div
              aria-label={`${caption} as the check read it on ${DEVICE_WORD[device].toLowerCase()}`}
              className={frameLook}
              data-browser-strip-stage="read"
              role="img"
            >
              {frameBody}
            </div>
          ) : live && !drawsBrowser ? (
            // The container's own browser is not this person's to open: a frame, not a button.
            <div
              aria-label={`Live view of ${caption} on ${DEVICE_WORD[device].toLowerCase()}`}
              className={frameLook}
              data-browser-strip-stage="live"
              role="img"
            >
              {frameBody}
            </div>
          ) : (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    aria-label={
                      stageSrc
                        ? `${running && onStage === latest ? "Live view of" : "View of"} ${caption} on ${DEVICE_WORD[device].toLowerCase()}`
                        : "Open the Browser panel"
                    }
                    className="flex min-h-0 flex-1 flex-col"
                    data-browser-strip-stage={running && onStage === latest ? "live" : "still"}
                    {...intent}
                    onClick={onStageClick}
                    variant="bare"
                  />
                }
              >
                <span className={frameLook}>{frameBody}</span>
              </TooltipTrigger>
              <TooltipPopup side="bottom">
                {running && onStage === latest ? "Open the Browser panel" : "Open the screenshot"}
              </TooltipPopup>
            </Tooltip>
          )}
        </div>
      ) : null}
      <div className="flex min-w-0 flex-none flex-col gap-0.5 @xl/strip:flex-1 @xl/strip:py-1">
        <p
          className={cn(
            "truncate font-medium text-line",
            failedOnStage ? "text-status-failed-text" : "text-foreground",
          )}
          data-browser-strip-title
        >
          {heading}
        </p>
        <Text render={<p />} truncate variant="remark">
          {facts}
        </Text>
        {failedOnStage ? (
          <p className="line-clamp-1 text-line text-status-failed-text @xl/strip:line-clamp-2">
            {browserCheckFailure(onStage)}
          </p>
        ) : null}
        <div
          ref={filmRef}
          className={cn(
            "mt-2 min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto scrollbar-none",
            staged ? "hidden @xl/strip:flex" : "flex",
          )}
          data-browser-strip-film
        >
          {strip.checks.map((check) => {
            const state = checks.stateOf(check);
            const live = state === "running";
            const takeDevice = browserCheckDevice(check);
            // No picture and no page read: it looked only at errors, the
            // console and requests.
            const unseen =
              state === "passed" &&
              check.screenshot === undefined &&
              check.browserRead === undefined;
            const takeWords = [
              check.deviceName ?? DEVICE_WORD[takeDevice],
              browserCheckCaption(check),
              state === "passed" || state === "not-known" || live
                ? null
                : state === "unfinished"
                  ? "not finished"
                  : state,
              live ? "running" : checkDuration(check),
            ]
              .filter(Boolean)
              .join(" · ");
            const label = `${browserCheckCaption(check)} on ${DEVICE_WORD[takeDevice].toLowerCase()}${
              state === "failed"
                ? ` — ${browserCheckFailure(check)}`
                : state === "retried"
                  ? ` — retried: ${browserCheckFailure(check)}`
                  : state === "unfinished"
                    ? " — not finished"
                    : live
                      ? " — running"
                      : ""
            }`;
            return (
              <Row
                key={check.key}
                aria-label={label}
                aria-pressed={check === onStage}
                data-browser-strip-frame={live ? "live" : state === "passed" ? "done" : state}
                lead={
                  // Every take's words start on one edge: its thumbnail, in its device's shape,
                  // sits in a slot as wide as a desktop's.
                  <span
                    className={cn(
                      "relative flex h-8 shrink-0 items-center justify-center overflow-hidden border bg-card",
                      TAKE_CLASS[takeDevice],
                      TAKE_FRAME[state],
                    )}
                    data-browser-strip-take-slot
                  >
                    {check.screenshot ? (
                      <TakeThumbnail
                        aspect={TAKE_ASPECT[takeDevice]}
                        src={takeSource(check.screenshot.src, threadRef)!}
                      />
                    ) : check.browserRead !== undefined ? (
                      <CheckRead
                        failure={null}
                        findings={null}
                        read={check.browserRead}
                        size="thumbnail"
                      />
                    ) : unseen ? (
                      <CodeXmlIcon aria-hidden="true" className="size-3 text-muted-foreground" />
                    ) : null}
                  </span>
                }
                meta={
                  live ? (
                    <Badge aria-label="Live" dot tone="info" />
                  ) : state === "failed" ? (
                    <XIcon aria-hidden="true" className="size-3.5 shrink-0 text-status-failed" />
                  ) : state === "retried" ? (
                    <RotateCcwIcon
                      aria-hidden="true"
                      className="size-3.5 shrink-0 text-status-attention"
                    />
                  ) : state === "unfinished" || state === "not-known" ? (
                    <MinusIcon
                      aria-hidden="true"
                      className="size-3.5 shrink-0 text-muted-foreground"
                    />
                  ) : (
                    <CheckIcon aria-hidden="true" className="size-3.5 shrink-0 text-status-ok" />
                  )
                }
                onClick={() => (live ? openPanel() : setPickedKey(check.key))}
                picked={check === onStage}
                pressable
                render={<button type="button" />}
                size="xs"
                thumbnail
                title={
                  <span className={check === onStage ? undefined : "text-muted-foreground"}>
                    {takeWords}
                  </span>
                }
              />
            );
          })}
        </div>
      </div>
    </div>
  );
  const look = { "data-browser-strip": "", "data-browser-strip-device": device };
  return bare ? (
    <div
      className={cn("@container/strip min-w-0 overflow-hidden", staged ? "h-66" : "max-h-66")}
      {...look}
    >
      {body}
    </div>
  ) : (
    // A light share of the ink, both palettes show it, a step under the Mate's bubble: the run
    // card's well.
    <Card
      className={cn("@container/strip min-w-0 overflow-hidden", staged ? "h-72" : "max-h-66")}
      variant="well"
      {...look}
    >
      <div className="min-h-0 flex-1 p-3">{body}</div>
    </Card>
  );
}

/**
 * The pictures a run's checks took, side by side in their devices' shapes — a
 * failed take outlined red, a retried one amber — each opening the picture
 * viewer with the others beside it; the one being taken now, the page as the
 * browser streams it; one that failed with no picture, its frame outlined red
 * saying what went wrong. Any other check with no picture is left out: what
 * it read is the stage's to show.
 */
export function BrowserTakes({
  checks,
  takes,
  onOpenImage,
  environmentId = null,
  threadRef = null,
  quiet,
}: {
  readonly checks: BrowserChecks;
  readonly takes: ReadonlyArray<ZeropsOperation>;
  readonly onOpenImage: (preview: ExpandedImagePreview) => void;
  /** Its run is at work or ended well: a failed take says so in no red (K9). */
  readonly quiet: boolean;
  /** Where the browser streams from, for a take still being taken. */
  readonly environmentId?: EnvironmentId | null;
  readonly threadRef?: ScopedThreadRef | null;
}) {
  const intent = useImageIntent();
  const shots = takes.flatMap((take) =>
    take.screenshot
      ? [
          {
            key: take.key,
            src: takeSource(take.screenshot.src, threadRef)!,
            name: browserCheckCaption(take),
          },
        ]
      : [],
  );
  const failedBare = (take: ZeropsOperation) =>
    take.screenshot === undefined && checks.stateOf(take) === "failed";
  if (shots.length === 0 && !takes.some((take) => take.phase === "running" || failedBare(take)))
    return null;
  // Each take that failed with no picture: what it checked, and why it failed. Why stands as a
  // line under the row: a frame is no room for a sentence (a 128 px box cut "couldn't get text
  // body: not run: the page answ…").
  const bare = new Map(
    takes.flatMap((take) =>
      failedBare(take)
        ? [
            [
              take.key,
              { caption: browserCheckCaption(take), reason: browserCheckFailure(take) },
            ] as const,
          ]
        : [],
    ),
  );
  // One line per reason: takes that failed for the same one share it, named by their pages.
  const captionsOf = new Map<string, Array<string>>();
  for (const { caption, reason } of bare.values()) {
    const captions = captionsOf.get(reason) ?? [];
    if (!captions.includes(caption)) captions.push(caption);
    captionsOf.set(reason, captions);
  }
  const reasons = [...captionsOf].map(([reason, captions]) =>
    takes.length > 1 ? `${captions.join(", ")}: ${reason}` : reason,
  );
  return (
    <div className="grid min-w-0 gap-1.5">
      {/* The first take on the text edge: the room its scroller keeps for a
        take's ring and the focus ring hangs outside it. */}
      <div
        className="-m-1 flex min-w-0 items-end gap-2 overflow-x-auto p-1 scrollbar-none"
        data-report-takes
      >
        {takes.map((take) => {
          if (take.phase === "running") {
            return (
              <LiveTake
                key={take.key}
                environmentId={environmentId}
                threadRef={threadRef}
                take={take}
              />
            );
          }
          const failed = bare.get(take.key);
          if (failed !== undefined)
            return (
              <FailedTake
                key={take.key}
                caption={failed.caption}
                quiet={quiet}
                reason={failed.reason}
                take={take}
              />
            );
          const src = takeSource(take.screenshot?.src, threadRef);
          if (src === undefined) return null;
          const state = checks.stateOf(take);
          const device = browserCheckDevice(take);
          const index = shots.findIndex((shot) => shot.key === take.key);
          return (
            <Button
              key={take.key}
              aria-label={`${browserCheckCaption(take)}${take.deviceName ? ` on ${take.deviceName}` : ""}${state === "failed" ? ", failed" : state === "retried" ? ", retried" : state === "unfinished" ? ", not finished" : ""}. Open the screenshot`}
              className="h-20 shrink-0 cursor-zoom-in"
              {...intent}
              data-report-take={device}
              onClick={() =>
                onOpenImage({ images: shots.map(({ src, name }) => ({ src, name })), index })
              }
              variant="bare"
            >
              <PictureFrame
                // A take among a run's pictures, in the shape of the device it was taken on.
                className={
                  device === "desktop"
                    ? "h-full w-32"
                    : device === "tablet"
                      ? "h-full w-15"
                      : "h-full w-9"
                }
                size="control"
                tone={
                  quiet
                    ? "default"
                    : state === "failed"
                      ? "failed"
                      : state === "retried"
                        ? "attention"
                        : "default"
                }
              >
                <TakeThumbnail aspect={TAKE_ASPECT[device]} src={src} />
              </PictureFrame>
            </Button>
          );
        })}
      </div>
      {reasons.map((reason) => (
        <Text
          key={reason}
          data-report-take-reason=""
          render={<p />}
          variant={quiet ? "meta" : "error"}
        >
          {reason}
        </Text>
      ))}
    </div>
  );
}

/**
 * The take being taken now: the page as the browser streams it, in the frame
 * its picture will stand in, so the row keeps its height when the picture
 * comes. Until the browser's first frame it is a browser opening a page
 * (`TakeOpening`), never an empty box (the owner, 2026-11-12: "if its really
 * browser, like show mini browser mock and some loading inside"). Busy, never
 * failure: the blue dot the stage's Live wears.
 */
function LiveTake({
  take,
  environmentId,
  threadRef,
}: {
  readonly take: ZeropsOperation;
  readonly environmentId: EnvironmentId | null;
  readonly threadRef: ScopedThreadRef | null;
}) {
  const device = browserCheckDevice(take);
  const read = useMateBrowserCallFrame(
    environmentId,
    take.callIds.length === 1 ? take.callIds[0]! : null,
    true,
    threadRef?.threadId ?? null,
  );
  const live = read.freshness === "live" ? read.frame : null;
  // Once the page has a frame the take keeps one: a read going stale between frames never brings
  // the opening browser back, nor fades the page in again.
  const [held, setHeld] = useState(live);
  if (live !== null && live !== held) setHeld(live);
  const frame = live ?? held;
  const src = useDecodedFrame(frame === null ? undefined : frameImageSrc(frame));
  return (
    <PictureFrame
      aria-label={`Checking ${browserCheckCaption(take)}`}
      className={
        device === "desktop"
          ? "h-20 shrink-0 w-32"
          : device === "tablet"
            ? "h-20 shrink-0 w-15"
            : "h-20 shrink-0 w-9"
      }
      data-report-take={device}
      data-report-take-live
      role="img"
      size="control"
    >
      {src === undefined ? (
        <TakeOpening device={device} />
      ) : (
        <img
          loading="eager"
          alt=""
          className="block size-full animate-run-fade object-cover object-top motion-reduce:animate-none"
          src={src}
        />
      )}
      <Dot className="absolute end-1.5 bottom-1.5" pulse size="sm" tone="info" />
    </PictureFrame>
  );
}

/**
 * A browser opening a page, in a take's frame: its bar — a window's three dots
 * where the frame is a desktop's, the address it is going to — and the page
 * still coming under it, in the product's own stand-ins. Drawn, never read:
 * the frame says what is being checked.
 */
function TakeOpening({ device }: { readonly device: BrowserDevice }) {
  return (
    <span aria-hidden="true" className="absolute inset-0 flex flex-col" data-report-take-opening>
      <span className="flex h-3.5 shrink-0 items-center gap-0.5 border-b border-border bg-muted/60 px-1.5">
        {device === "desktop" ? (
          <>
            <span className="size-1 shrink-0 rounded-full bg-muted-foreground/35" />
            <span className="size-1 shrink-0 rounded-full bg-muted-foreground/35" />
            <span className="size-1 shrink-0 rounded-full bg-muted-foreground/35" />
          </>
        ) : null}
        <span className="ms-0.5 h-1.5 min-w-0 flex-1 rounded-full bg-muted-foreground/15" />
      </span>
      <span className="flex min-h-0 flex-1 flex-col gap-1 p-1.5">
        <Skeleton className="h-1.5 w-2/5 shrink-0" surface="card" />
        <Skeleton className="h-1 w-4/5 shrink-0" surface="card" />
        <Skeleton className="h-1 w-3/5 shrink-0" surface="card" />
        <Skeleton className="mt-0.5 min-h-0 w-full flex-1" surface="card" />
      </span>
    </span>
  );
}

/**
 * A take that failed and took no picture: its frame all the same, outlined red
 * as a failed picture is, its mark in it — so a row saying a check failed
 * shows which (Nova, 2026-09-28: port 9 refused, and the row's only picture
 * was of the page that passed). What went wrong is the line under the row.
 */
function FailedTake({
  take,
  caption,
  reason,
  quiet,
}: {
  readonly take: ZeropsOperation;
  readonly caption: string;
  readonly reason: string | null;
  readonly quiet: boolean;
}) {
  const device = browserCheckDevice(take);
  return (
    <PictureFrame
      aria-label={`${caption} failed${reason === null ? "" : `: ${reason}`}`}
      className={
        device === "desktop"
          ? "h-20 shrink-0 w-32"
          : device === "tablet"
            ? "h-20 shrink-0 w-15"
            : "h-20 shrink-0 w-9"
      }
      data-report-take={device}
      data-report-take-failed
      role="img"
      size="control"
      tone={quiet ? "default" : "failed"}
    >
      <span className="flex size-full items-center justify-center">
        <XIcon
          aria-hidden="true"
          className={cn(
            "size-3.5 shrink-0",
            quiet ? "text-muted-foreground" : "text-status-failed-text",
          )}
        />
      </span>
    </PictureFrame>
  );
}
