import { Link, useNavigate } from "@tanstack/react-router";
import type { AppAddress } from "@t3tools/client-runtime/zerops";
import { useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";

import { Button, InlineButton } from "~/components/ui/button";
import { PictureFrame } from "~/components/ui/picture-frame";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { cn } from "~/lib/utils";
import { RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY } from "~/rightPanelLayout";
import { previewFrameNavigation, previewFrameSandbox } from "~/zerops/previewFrame";
import { PREVIEW_WIDTHS, previewWidth, type PreviewWidthChoice } from "~/zerops/previewWidth";
import type { PreviewRunRequest } from "~/zerops/previewWindowLocation";

import type { WorkPreviewWindow } from "../previewWindow/previewWindow.logic";
import { PreviewBar } from "./PreviewBar";
import { PreviewFoot, type PreviewLocation } from "./PreviewFoot";
import { pictureState, type PictureState } from "./preview.logic";
import { PreviewStatus } from "./PreviewStatus";

interface PictureProps {
  readonly fullPage: PreviewLocation;
  readonly onOpen?: ((request?: PreviewRunRequest) => void) | undefined;
  readonly onStart?: (() => PreviewRunRequest | undefined) | undefined;
}

export function PreviewPicture({
  fullPage,
  onOpen,
  onStart,
  state,
  children,
}: PictureProps & { readonly state: PictureState; readonly children?: ReactNode }) {
  const narrow = useMediaQuery(RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY);
  const navigate = useNavigate();
  if (state.kind === "no-address") return null;
  const opens = state.kind === "loading" || state.kind === "ready";
  const openLabel = narrow ? "Open full page" : "Open here";
  function start() {
    const request = onStart?.();
    if (request === undefined) return;
    if (narrow) void navigate({ ...fullPage, state: { previewRunRequest: request } });
    else onOpen?.(request);
  }
  return (
    <PictureFrame
      className="has-[[data-preview-open]:hover]:after:inset-ring-foreground/20 has-[[data-preview-open]:focus-visible]:after:inset-ring-2 has-[[data-preview-open]:focus-visible]:after:inset-ring-ring"
      render={<div />}
      tone={state.kind === "did-not-start" ? "failed" : undefined}
    >
      <div
        className="relative grid aspect-video place-items-center overflow-hidden"
        data-preview-picture={state.kind}
      >
        {children}
        {state.kind === "loading" ? <Spinner size="sm" tone="busy" /> : null}
        {state.kind === "stopped" ? <Text variant="meta">Its Preview is stopped</Text> : null}
        {state.kind === "empty" ? <Text variant="meta">No picture yet</Text> : null}
        {state.kind === "start-and-open" ? (
          <Tooltip>
            <TooltipTrigger render={<Button onClick={start} size="sm" variant="secondary" />}>
              Start and open
            </TooltipTrigger>
            <TooltipPopup>It runs against today's data and vault values.</TooltipPopup>
          </Tooltip>
        ) : null}
        {state.kind === "did-not-start" ? (
          <div className="grid justify-items-center gap-2 p-3 text-center" role="status">
            <Text variant="error">Did not start · {state.reason}</Text>
            {state.start ? (
              <Button onClick={start} size="sm" variant="secondary">
                Start
              </Button>
            ) : null}
          </div>
        ) : null}
        {opens ? (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  aria-label={openLabel}
                  className="absolute inset-0 size-full"
                  data-preview-open=""
                  onClick={narrow ? undefined : () => onOpen?.()}
                  render={narrow ? <Link {...fullPage} /> : undefined}
                  variant="bare"
                />
              }
            />
            <TooltipPopup>{openLabel}</TooltipPopup>
          </Tooltip>
        ) : null}
      </div>
      <PreviewFoot address={state.address} fullPage={narrow ? undefined : fullPage} />
    </PictureFrame>
  );
}

function PicturePage({
  address,
  frame,
  work,
  ...props
}: PictureProps & {
  readonly address: AppAddress;
  readonly frame: ReturnType<typeof previewFrameNavigation>;
  readonly work: WorkPreviewWindow["view"] | undefined;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState(false);
  const width = PREVIEW_WIDTHS.laptop.width;

  useLayoutEffect(() => {
    const element = viewport.current;
    if (element === null) return;
    const fit = () => {
      const { scale } = previewWidth("laptop", element.getBoundingClientRect().width);
      element.style.setProperty("--preview-scale", String(scale));
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <PreviewPicture {...props} state={pictureState(address, loaded, work)}>
      <div className="absolute inset-0" ref={viewport}>
        <iframe
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute top-0 left-0 block origin-top-left scale-(--preview-scale) border-0",
            !loaded && "invisible",
          )}
          height={(width * 9) / 16}
          inert
          onLoad={() => setLoaded(true)}
          referrerPolicy="no-referrer"
          sandbox={previewFrameSandbox(frame.src)}
          src={frame.src}
          tabIndex={-1}
          title={`Preview of ${address.host}`}
          width={width}
        />
      </div>
    </PreviewPicture>
  );
}

type PreviewBarProps = ComponentProps<typeof PreviewBar>;
type BarMode<Size extends "panel" | "full"> = Omit<
  Extract<PreviewBarProps, { size: Size }>,
  "address" | "children" | "narrow" | "onReload" | "onStopRunning" | "stopping"
>;
type InteractiveProps = (
  | BarMode<"panel">
  | (BarMode<"full"> & {
      readonly issue?: string | undefined;
      readonly onReadAgain?: (() => void) | undefined;
    })
) &
  ComponentProps<typeof PreviewStatus>;
type FrameProps =
  | InteractiveProps
  | (PictureProps & {
      readonly size: "picture";
      readonly address?: AppAddress | undefined;
      readonly work?: WorkPreviewWindow["view"] | undefined;
    });

export function PreviewFrame(props: FrameProps) {
  if (props.size !== "picture") return <InteractiveFrame {...props} />;

  const { address, work, ...picture } = props;
  const state = pictureState(address, false, work);
  if (state.kind !== "loading") {
    return <PreviewPicture {...picture} state={state} />;
  }
  const frame = previewFrameNavigation(state.address, 0);
  return (
    <PicturePage
      {...picture}
      address={state.address}
      frame={frame}
      key={JSON.stringify([frame.key, frame.src])}
      work={work}
    />
  );
}

function InteractiveFrame(props: InteractiveProps) {
  const { view, groupName, onStart, onStop, stopping } = props;
  const sheet = useMediaQuery(RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY);
  const [revision, setRevision] = useState(0);
  const address = view.kind === "target" || view.kind === "running" ? view.target : undefined;
  const frame = address === undefined ? undefined : previewFrameNavigation(address, revision);
  const full = props.size === "full";
  const narrow = full && sheet;
  const Surface = full ? "main" : "div";
  const title = full ? props.work?.title : props.title;
  const stop = view.kind === "running" ? view.stop : undefined;
  return (
    <Surface
      aria-label={full ? "Preview window" : "Preview"}
      className={cn(
        "flex min-h-0 min-w-0 flex-1 flex-col",
        full && "@container/preview bg-background",
      )}
      role={full ? undefined : "region"}
    >
      <PreviewBar
        {...props}
        address={address}
        narrow={narrow}
        onReload={() => setRevision((value) => value + 1)}
        onStopRunning={stop === undefined || onStop === undefined ? undefined : () => onStop(stop)}
      >
        {full && (props.issue !== undefined || props.onReadAgain !== undefined) ? (
          <div className="flex items-center gap-2 px-3 py-1">
            {props.issue === undefined ? null : (
              <Text role="status" variant="error">
                {props.issue}
              </Text>
            )}
            {props.onReadAgain === undefined ? null : (
              <InlineButton onClick={props.onReadAgain}>Read again</InlineButton>
            )}
          </div>
        ) : null}
        {frame === undefined ? (
          <PreviewStatus
            groupName={groupName}
            onStart={onStart}
            onStop={onStop}
            stopping={stopping}
            title={title}
            view={view}
          />
        ) : (
          <PreviewViewport
            choice={full && !narrow ? props.width.choice : "fit"}
            frame={frame}
            title={title ?? `Preview of ${address?.host ?? groupName ?? "the application"}`}
          />
        )}
      </PreviewBar>
    </Surface>
  );
}

function PreviewViewport({
  choice,
  frame,
  title,
}: {
  readonly choice: PreviewWidthChoice;
  readonly frame: ReturnType<typeof previewFrameNavigation>;
  readonly title: string;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState<number>();
  const preset = PREVIEW_WIDTHS[choice];
  const fixed = preset.width !== null;
  const { width, scale } = previewWidth(choice, room ?? preset.width ?? 0);

  useLayoutEffect(() => {
    const element = viewport.current;
    if (!fixed || element === null) return;
    const measure = () => setRoom(element.getBoundingClientRect().width);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [fixed]);

  return (
    <div className={cn("flex min-h-0 flex-1 flex-col", fixed && "bg-muted/40 px-6")}>
      {fixed ? (
        <Text className="shrink-0 py-2 text-center" variant="meta">
          {preset.label} · {width} px wide
          {scale < 1 ? ` · shown at ${Math.round(scale * 100)}%` : null}
        </Text>
      ) : null}
      <div className="flex min-h-0 flex-1 justify-center overflow-clip" ref={viewport}>
        <iframe
          className={cn(
            "shrink-0 border-0",
            fixed ? "origin-top outline -outline-offset-1 outline-border" : "w-full",
          )}
          key={frame.key}
          referrerPolicy="no-referrer"
          sandbox={previewFrameSandbox(frame.src, "interactive")}
          src={frame.src}
          style={
            fixed
              ? { width, scale: String(scale), height: scale > 0 ? `${100 / scale}%` : undefined }
              : undefined
          }
          title={title}
        />
      </div>
    </div>
  );
}
