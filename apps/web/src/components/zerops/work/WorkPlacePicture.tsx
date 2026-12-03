import { Link } from "@tanstack/react-router";
import type { AppAddress } from "@t3tools/client-runtime/zerops";
import { useLayoutEffect, useRef } from "react";

import { Button } from "~/components/ui/button";
import { PictureFrame } from "~/components/ui/picture-frame";
import { previewFrameNavigation, previewFrameSandbox } from "~/zerops/previewFrame";
import {
  previewWindowLocation,
  usePreviewWindowSource,
  type PreviewWorkReference,
} from "~/zerops/previewWindowLocation";

const PAGE_WIDTH = 1280;
const PAGE_HEIGHT = 720;

export function WorkPlacePicture({
  address,
  groupId,
  work,
}: {
  readonly address: AppAddress;
  readonly groupId: string;
  readonly work?: PreviewWorkReference | undefined;
}) {
  const source = usePreviewWindowSource();
  const frame = previewFrameNavigation(address, 0);
  const viewport = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const element = viewport.current;
    if (element === null) return;
    const fit = () =>
      element.style.setProperty("--page-scale", String(element.clientWidth / PAGE_WIDTH));
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <PictureFrame className="aspect-video" render={<div />}>
      <div className="size-full" ref={viewport}>
        <iframe
          aria-hidden="true"
          className="pointer-events-none absolute start-0 top-0 block origin-top-left scale-(--page-scale) border-0"
          height={PAGE_HEIGHT}
          key={frame.key}
          referrerPolicy="no-referrer"
          sandbox={previewFrameSandbox(frame.src)}
          src={frame.src}
          tabIndex={-1}
          title={`Preview of ${address.host}`}
          width={PAGE_WIDTH}
        />
      </div>
      <Button
        className="absolute end-2 bottom-2"
        render={<Link {...previewWindowLocation(groupId, address.host, source, work)} />}
        size="sm"
        variant="secondary"
      >
        Open
      </Button>
    </PictureFrame>
  );
}
