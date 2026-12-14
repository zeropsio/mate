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

export const ExpandedImageDialog = memo(function ExpandedImageDialog({
  preview,
  onClose,
  onEditInExpress,
}: ExpandedImageDialogProps) {
  const [imageOffset, setImageOffset] = useState(0);
  const zoomableImageRef = useRef<ZoomableImageHandle>(null);
  const [failedImageSrc, setFailedImageSrc] = useState<string | null>(null);
  const index = (preview.index + imageOffset + preview.images.length) % preview.images.length;

  const navigateImage = useCallback((direction: -1 | 1) => {
    setImageOffset((current) => current + direction);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (zoomableImageRef.current?.pan(event.key)) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (preview.images.length <= 1) return;
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        event.stopPropagation();
        navigateImage(-1);
        return;
      }
      if (event.key !== "ArrowRight") return;
      event.preventDefault();
      event.stopPropagation();
      navigateImage(1);
    };
    // Heard as it goes down: the dialog's popup stops the arrows on their way back up (Base UI keeps
    // them for composite widgets), so from its focused close press they never reached the window.
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [navigateImage, preview.images.length]);

  const item = preview.images[index];
  const reference = parseMateImageSource(item?.src);
  const original = useMateImage(
    reference === null ? null : { ...reference, rendition: "original" },
  );
  const previousIntent = useImageIntent(
    preview.images[(index - 1 + preview.images.length) % preview.images.length]?.src,
  );
  const nextIntent = useImageIntent(preview.images[(index + 1) % preview.images.length]?.src);
  if (!item) return null;

  return (
    // The kit's media dialog does the modal work: the focus trap, Esc, the scroll lock, and what
    // is inert behind it. The arrows and the zoom's own keys are the viewer's.
    <Dialog
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      open
    >
      <DialogMediaPopup aria-label="Expanded image preview">
        <div className="flex size-full items-center justify-center px-4 py-6 [--media-height:min(86vh,calc(100vh-160px))] [--media-width:92vw] sm:[--media-width:calc(92vw-96px)]">
          <Button
            variant="bare"
            className="absolute inset-0 z-0 cursor-zoom-out"
            aria-label="Close image preview"
            onClick={onClose}
          />
          <DialogMediaClose label="Close image preview" />
          {preview.images.length > 1 && (
            <DialogMediaStep
              label="Previous image"
              side="before"
              {...previousIntent}
              onClick={() => navigateImage(-1)}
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
                  className="ml-3"
                  render={
                    <a download={original.read.occurrence?.name ?? item.name} href={original.url} />
                  }
                  tone="muted"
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
          {preview.images.length > 1 && (
            <DialogMediaStep
              label="Next image"
              side="after"
              {...nextIntent}
              onClick={() => navigateImage(1)}
            />
          )}
        </div>
      </DialogMediaPopup>
    </Dialog>
  );
});
