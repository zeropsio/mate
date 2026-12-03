import type { AppAddress } from "@t3tools/client-runtime/zerops";
import { useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { PictureFrame } from "~/components/ui/picture-frame";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";
import { previewFrameNavigation, previewFrameSandbox } from "~/zerops/previewFrame";

import type { WorkPreviewWindow } from "../previewWindow/previewWindow.logic";
import { PreviewBar } from "./PreviewBar";
import { PreviewFoot, type PreviewLocation } from "./PreviewFoot";
import { pictureState, PREVIEW_WIDTHS, previewWidth, type PictureState } from "./preview.logic";
import { PreviewStatus } from "./PreviewStatus";

interface PictureProps {
  readonly fullPage: PreviewLocation;
  readonly onOpen?: (() => void) | undefined;
  readonly onStart?: (() => void) | undefined;
}

export function PreviewPicture({
  fullPage,
  onOpen,
  onStart,
  state,
  children,
}: PictureProps & { readonly state: PictureState; readonly children?: ReactNode }) {
  if (state.kind === "no-address") return null;
  const opens = state.kind === "loading" || state.kind === "ready";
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
            <TooltipTrigger render={<Button onClick={onStart} size="sm" variant="secondary" />}>
              Start and open
            </TooltipTrigger>
            <TooltipPopup>It runs against today's data and vault values.</TooltipPopup>
          </Tooltip>
        ) : null}
        {state.kind === "did-not-start" ? (
          <div className="grid justify-items-center gap-2 p-3 text-center" role="status">
            <Text variant="error">Did not start · {state.reason}</Text>
            {state.start ? (
              <Button onClick={onStart} size="sm" variant="secondary">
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
                  aria-label="Open here"
                  className="absolute inset-0 size-full"
                  data-preview-open=""
                  onClick={onOpen}
                  variant="bare"
                />
              }
            />
            <TooltipPopup>Open here</TooltipPopup>
          </Tooltip>
        ) : null}
      </div>
      <PreviewFoot address={state.address} fullPage={fullPage} />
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
          height={(PREVIEW_WIDTHS.laptop * 9) / 16}
          inert
          onLoad={() => setLoaded(true)}
          referrerPolicy="no-referrer"
          sandbox={previewFrameSandbox(frame.src)}
          src={frame.src}
          tabIndex={-1}
          title={`Preview of ${address.host}`}
          width={PREVIEW_WIDTHS.laptop}
        />
      </div>
    </PreviewPicture>
  );
}

type FrameProps =
  | (PictureProps & {
      readonly size: "picture";
      readonly address?: AppAddress | undefined;
      readonly work?: WorkPreviewWindow["view"] | undefined;
    })
  | ({
      readonly size: "panel";
      readonly view: WorkPreviewWindow["view"];
    } & Omit<ComponentProps<typeof PreviewBar>, "address" | "onReload"> &
      Omit<ComponentProps<typeof PreviewStatus>, "view">);

export function PreviewFrame(props: FrameProps) {
  if (props.size === "panel") return <PanelFrame {...props} />;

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

function PanelFrame({
  view,
  back,
  fullPage,
  version,
  ...status
}: Extract<FrameProps, { size: "panel" }>) {
  const [revision, setRevision] = useState(0);
  const address = view.kind === "target" || view.kind === "running" ? view.target : undefined;
  const frame = address === undefined ? undefined : previewFrameNavigation(address, revision);
  return (
    <div aria-label="Preview in Work" className="flex min-h-0 flex-1 flex-col" role="region">
      <PreviewBar
        address={address}
        back={back}
        fullPage={fullPage}
        onReload={() => setRevision((value) => value + 1)}
        version={version}
      />
      {frame === undefined ? (
        <PreviewStatus {...status} view={view} />
      ) : (
        <iframe
          className="min-h-0 w-full flex-1 border-0"
          key={frame.key}
          referrerPolicy="no-referrer"
          sandbox={previewFrameSandbox(frame.src, "interactive")}
          src={frame.src}
          title={`Preview of ${address?.host ?? back.label}`}
        />
      )}
    </div>
  );
}
