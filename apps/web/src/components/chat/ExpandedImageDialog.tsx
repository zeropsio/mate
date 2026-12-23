import { oneOrMany } from "@t3tools/shared/listWords";
import { parseMateImageSource } from "@t3tools/client-runtime/data";
import { useMateImage, useImageIntent } from "~/assets/MateImages";
import { AssetImage } from "~/assets/AssetImage";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { Button, InlineButton } from "../ui/button";
import { ExpressMark } from "../express/ExpressMark";
import { Dialog, DialogMediaClose, DialogMediaPopup, DialogMediaStep } from "../ui/dialog";
import type { ExpandedImagePreview } from "./ExpandedImagePreview";
import { ZoomableImage, type ZoomableImageHandle } from "./ZoomableImage";

interface ExpandedImageDialogProps {
  preview: ExpandedImagePreview;
  onClose: () => void;
  /** Opens the original in the Express tab to edit; absent where Express is not available. */
  onEditInExpress?: ((picture: Blob, name: string) => void) | undefined;
}

/** How far a finger travels sideways, and mostly sideways, before the picture steps. */
const SWIPE_PX = 48;

export const ExpandedImageDialog = memo(function ExpandedImageDialog({
  preview,
  onClose,
  onEditInExpress,
}: ExpandedImageDialogProps) {
  const last = preview.images.length - 1;
  // From the first picture to the last and no further: a step past either end is no step.
  const [index, setIndex] = useState(() => Math.min(Math.max(preview.index, 0), last));
  const zoomableImageRef = useRef<ZoomableImageHandle>(null);
  const swipeRef = useRef<{ readonly x: number; readonly y: number } | null>(null);
  const [failedImageSrc, setFailedImageSrc] = useState<string | null>(null);

  const step = useCallback(
    (direction: -1 | 1) => {
      setIndex((current) => Math.min(Math.max(current + direction, 0), last));
    },
    [last],
  );

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (zoomableImageRef.current?.pan(event.key)) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (last < 1) return;
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        event.stopPropagation();
        step(-1);
        return;
      }
      if (event.key !== "ArrowRight") return;
      event.preventDefault();
      event.stopPropagation();
      step(1);
    };
    // Heard as it goes down: the dialog's popup stops the arrows on their way back up (Base UI keeps
    // them for composite widgets), so from its focused close press they never reached the window.
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [last, step]);

  const item = preview.images[index];
  const hasPrevious = index > 0;
  const hasNext = index < last;
  const reference = parseMateImageSource(item?.src);
  const original = useMateImage(
    reference === null ? null : { ...reference, rendition: "original" },
  );
  const previousIntent = useImageIntent(hasPrevious ? preview.images[index - 1]?.src : undefined);
  const nextIntent = useImageIntent(hasNext ? preview.images[index + 1]?.src : undefined);
  if (!item) return null;

  return (
    // The kit's media dialog does the modal work: the focus trap, Esc, the scroll lock, and what
    // is inert behind it. The arrows, the swipe and the zoom's own keys are the viewer's.
    <Dialog
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      open
    >
      <DialogMediaPopup aria-label="Expanded image preview">
        {/* A finger's sideways swipe steps as the arrows do (the owner, 2026-12-22, on an iPhone:
            the pictures past the first could not be reached), unless the picture is zoomed in
            and the swipe moves it; a second finger is a pinch, never a step. */}
        <div
          className="flex size-full items-center justify-center px-4 py-6 [--media-height:min(86vh,calc(100vh-160px))] [--media-width:92vw] sm:[--media-width:calc(92vw-96px)]"
          onTouchCancel={() => {
            swipeRef.current = null;
          }}
          onTouchEnd={(event) => {
            const start = swipeRef.current;
            swipeRef.current = null;
            const end = event.changedTouches.item(0);
            if (start === null || end === null) return;
            const across = end.clientX - start.x;
            const down = end.clientY - start.y;
            if (Math.abs(across) < SWIPE_PX || Math.abs(across) < Math.abs(down) * 1.5) return;
            step(across < 0 ? 1 : -1);
          }}
          onTouchMove={(event) => {
            if (event.touches.length > 1) swipeRef.current = null;
          }}
          onTouchStart={(event) => {
            const touch = event.touches.item(0);
            swipeRef.current =
              event.touches.length === 1 &&
              touch !== null &&
              zoomableImageRef.current?.pansSideways() !== true
                ? { x: touch.clientX, y: touch.clientY }
                : null;
          }}
        >
          <Button
            variant="bare"
            className="absolute inset-0 z-0 cursor-zoom-out"
            aria-label="Close image preview"
            onClick={onClose}
          />
          <DialogMediaClose label="Close image preview" />
          {hasPrevious && (
            <DialogMediaStep
              label="Previous image"
              side="before"
              {...previousIntent}
              onClick={() => step(-1)}
            />
          )}
          <div className="relative isolate z-10 max-h-[92vh] max-w-[var(--media-width)]">
            {failedImageSrc === item.src ? (
              <AssetImage
                loading="lazy"
                decoding="async"
                src={item.src}
                alt={item.name}
                className="max-h-[var(--media-height)] max-w-[var(--media-width)] select-none rounded-card border border-border/70 bg-background object-contain shadow-2xl"
                draggable={false}
              />
            ) : (
              <ZoomableImage
                ref={zoomableImageRef}
                key={`${index}:${item.src}`}
                src={item.src}
                name={item.name}
                dimensions={original.dimensions}
                onError={() => setFailedImageSrc(item.src)}
              />
            )}
            <p className="mt-2 max-w-[var(--media-width)] truncate text-center text-caption text-muted-foreground/80">
              {item.name}
              {reference !== null && original.read.kind === "ready" && original.url ? (
                <InlineButton
                  className="ml-3 text-current"
                  render={
                    <a download={original.read.occurrence?.name ?? item.name} href={original.url} />
                  }
                  tone="act"
                >
                  Download original
                </InlineButton>
              ) : null}
              {oneOrMany(preview.images.length, "", ` (${index + 1}/${preview.images.length})`)}
            </p>
            {onEditInExpress !== undefined && original.read.kind === "ready" ? (
              <div className="mt-3 flex justify-center">
                <Button
                  onClick={() => {
                    if (original.read.kind !== "ready") return;
                    onEditInExpress(
                      original.read.blob,
                      original.read.occurrence?.name ?? item.name,
                    );
                    onClose();
                  }}
                  size="sm"
                  variant="secondary"
                >
                  <ExpressMark className="size-4 rounded-mark" />
                  Edit image with Adobe Express
                </Button>
              </div>
            ) : null}
          </div>
          {hasNext && (
            <DialogMediaStep
              label="Next image"
              side="after"
              {...nextIntent}
              onClick={() => step(1)}
            />
          )}
        </div>
      </DialogMediaPopup>
    </Dialog>
  );
});
