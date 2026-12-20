/**
 * A task brief's pictures where they stood in its words: a row of thumbnails 80 px tall on the
 * control's corner,
 * as the composer shows a picture, each numbered as the brief names it and opening the viewer the
 * conversation opens a message's pictures in, the brief's others beside it. Each holds its box
 * from the first paint, so nothing moves when its bytes arrive; one that cannot be read stays that
 * box with a quiet line saying so.
 *
 * Read from HQ as the person where the brief names them (`HqBriefPictures`), or from the Mate's
 * own store where its conversation carries them (`AttachedPictures`), as a picture ask's card
 * shows the pictures the person sent it; a request quoted before its work has a name reads its
 * pictures from that store the same way (`AttachedThumbnails`, `QuotedRequest`).
 */
import type { EnvironmentId } from "@t3tools/contracts";
import type { TaskPicture } from "@t3tools/shared/taskPictures";
import { useMemo, useState, type ReactNode } from "react";

import { AssetImage, ImageUnavailable } from "~/assets/AssetImage";
import { useAssetUrlStates } from "~/assets/assetUrls";
import { useNearViewport } from "~/hooks/useNearViewport";
import { selectMessageImageResources } from "~/session-logic";
import type { ChatImageAttachment } from "~/types";
import { useHqPictureSource, useProjectedTaskPicture } from "~/zerops/useProjectedHqPicture";

import { ExpandedImageDialog } from "../chat/ExpandedImageDialog";
import type { ExpandedImagePreview } from "../chat/ExpandedImagePreview";
import { Button } from "../ui/button";
import { PictureFrame } from "../ui/picture-frame";
import { StepNumber } from "../ui/step-number";

/** Where a thumbnail stands: read, still read, or not to be read. */
export type Thumbnail =
  | { readonly kind: "reading" }
  | { readonly kind: "read"; readonly src: string }
  | { readonly kind: "failed" };

/** One box for every thumbnail, whatever its shape: it holds before the picture's size is known. */
const BOX = "h-20 w-32";

function BriefThumbnail({
  n,
  numbered,
  thumbnail,
  onOpen,
}: {
  readonly n: number;
  /** Whether it wears its number: only where the brief has another picture to tell it from. */
  readonly numbered: boolean;
  readonly thumbnail: Thumbnail;
  readonly onOpen: (press: HTMLElement) => void;
}) {
  const frame =
    thumbnail.kind === "read" ? (
      <Button
        aria-label={`Open picture ${String(n)}`}
        className="block cursor-zoom-in"
        onClick={(event) => onOpen(event.currentTarget)}
        variant="bare"
      >
        <PictureFrame className={BOX} size="control">
          <AssetImage
            alt={`Picture ${String(n)}`}
            className="block size-full object-cover object-top"
            data-brief-picture=""
            decoding="async"
            draggable={false}
            src={thumbnail.src}
          />
        </PictureFrame>
      </Button>
    ) : thumbnail.kind === "failed" ? (
      <PictureFrame className={BOX} size="control">
        <ImageUnavailable className="size-full" reason="Can’t be shown" />
      </PictureFrame>
    ) : (
      <PictureFrame
        aria-label={`Picture ${String(n)}`}
        className={BOX}
        role="img"
        size="control"
        waiting
      />
    );
  return (
    <figure className="relative m-0 flex-none">
      {frame}
      {numbered ? (
        <StepNumber
          aria-hidden="true"
          className="pointer-events-none absolute top-1.5 left-1.5"
          n={n}
          size="sm"
          state="current"
        />
      ) : null}
    </figure>
  );
}

/**
 * The row, and the viewer over everything while a picture of it is open: every picture of the
 * row read so far beside it, in the row's order.
 */
function Strip({
  children,
}: {
  readonly children: (open: (press: HTMLElement) => void) => ReactNode;
}) {
  const [opened, setOpened] = useState<ExpandedImagePreview | null>(null);
  const open = (press: HTMLElement) => {
    const pressed = press.querySelector("img[data-brief-picture]");
    const brief = press.closest("[data-task-brief]") ?? press.closest("[data-brief-pictures]");
    const read = [...(brief?.querySelectorAll<HTMLImageElement>("img[data-brief-picture]") ?? [])];
    const index = pressed === null ? -1 : read.indexOf(pressed as HTMLImageElement);
    if (index < 0) return;
    setOpened({ images: read.map((image) => ({ src: image.src, name: image.alt })), index });
  };
  return (
    <>
      <div className="flex flex-wrap items-start gap-2" data-brief-pictures="">
        {children(open)}
      </div>
      {opened === null ? null : (
        <ExpandedImageDialog onClose={() => setOpened(null)} preview={opened} />
      )}
    </>
  );
}

/** A picture the brief names, read from HQ as the person once it nears the screen. */
function HqBriefPicture({
  picture,
  n,
  numbered,
  onOpen,
}: {
  readonly picture: TaskPicture;
  readonly n: number;
  readonly numbered: boolean;
  readonly onOpen: (press: HTMLElement) => void;
}) {
  const source = useHqPictureSource();
  const { ref, near } = useNearViewport<HTMLDivElement>();
  const state = useProjectedTaskPicture(source, picture, near);
  return (
    <div ref={ref}>
      <BriefThumbnail
        n={n}
        numbered={numbered}
        onOpen={onOpen}
        thumbnail={
          state.kind === "read"
            ? { kind: "read", src: state.src }
            : state.kind === "failed"
              ? { kind: "failed" }
              : { kind: "reading" }
        }
      />
    </div>
  );
}

/** Pictures that stand together in a brief, read from HQ (`taskBriefShown`'s `hq`). */
export function HqBriefPictures({
  pictures,
  numbered,
}: {
  readonly pictures: ReadonlyArray<{ readonly n: number; readonly hq: TaskPicture | null }>;
  readonly numbered: boolean;
}) {
  return (
    <Strip>
      {(open) =>
        pictures.map(({ n, hq }) =>
          hq === null ? null : (
            <HqBriefPicture key={n} n={n} numbered={numbered} onOpen={open} picture={hq} />
          ),
        )
      }
    </Strip>
  );
}

/**
 * Each of a Mate's conversation's pictures as its own store reads it, by its id, for `children` to
 * draw: read, still read, or not to be read. One this page still sends stands at its own preview.
 */
export function AttachedThumbnails({
  environmentId,
  images,
  children,
}: {
  readonly environmentId: EnvironmentId;
  readonly images: ReadonlyArray<ChatImageAttachment>;
  readonly children: (thumbnails: ReadonlyMap<string, Thumbnail>) => ReactNode;
}) {
  const resources = useMemo(() => selectMessageImageResources(images), [images]);
  const states = useAssetUrlStates(environmentId, resources);
  const thumbnails = useMemo(
    () =>
      new Map(
        images.map((image): readonly [string, Thumbnail] => {
          const at = resources.findIndex((resource) => resource.attachmentId === image.id);
          const state = at < 0 ? undefined : states[at];
          return [
            image.id,
            state?._tag === "Success"
              ? { kind: "read", src: state.url }
              : state?._tag === "Failure"
                ? { kind: "failed" }
                : state === undefined && image.previewUrl !== undefined
                  ? { kind: "read", src: image.previewUrl }
                  : { kind: "reading" },
          ];
        }),
      ),
    [images, resources, states],
  );
  return children(thumbnails);
}

type AttachedProps = Parameters<typeof AttachedThumbnails>[0];

/**
 * Pictures a Mate's conversation carries, standing together (in a brief, or on the picture ask
 * they answered), from the Mate's own store: picture n is the list's n-th.
 */
export function AttachedPictures({
  environmentId,
  images,
  pictures,
  numbered,
}: {
  readonly environmentId: AttachedProps["environmentId"];
  readonly images: AttachedProps["images"];
  readonly pictures: ReadonlyArray<{ readonly n: number }>;
  readonly numbered: boolean;
}) {
  const shown = useMemo(
    () =>
      pictures.flatMap(({ n }) =>
        images[n - 1] === undefined ? [] : [{ n, image: images[n - 1]! }],
      ),
    [images, pictures],
  );
  const shownImages = useMemo(() => shown.map(({ image }) => image), [shown]);
  return (
    <AttachedThumbnails environmentId={environmentId} images={shownImages}>
      {(thumbnails) => (
        <Strip>
          {(open) =>
            shown.map(({ n, image }) => (
              <BriefThumbnail
                key={image.id}
                n={n}
                numbered={numbered}
                onOpen={open}
                thumbnail={thumbnails.get(image.id) ?? { kind: "reading" }}
              />
            ))
          }
        </Strip>
      )}
    </AttachedThumbnails>
  );
}
