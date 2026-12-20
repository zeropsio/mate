/**
 * A request quoted where work with no name yet stands (`draftlessName`): the first line of the
 * person's words, then its pictures small at the line's height, the first three and a count of the
 * rest; a request of pictures alone shows them alone. A picture that cannot be shown keeps its
 * place as a picture's mark. No label ever stands in for a picture.
 */
import type { QuotedPictures } from "@t3tools/client-runtime/zerops/work/workTitle";
import { countWords } from "@t3tools/shared/listWords";
import { ImageIcon } from "lucide-react";
import { useMemo } from "react";

import { AssetImage } from "~/assets/AssetImage";
import { PictureFrame } from "~/components/ui/picture-frame";
import { Text } from "~/components/ui/text";
import { cn } from "~/lib/utils";

import { AttachedThumbnails, type Thumbnail } from "../TaskBriefPictures";

type Attached = Parameters<typeof AttachedThumbnails>[0];

/**
 * A request's pictures as its quote draws them (`QuotedPictures`), each its image or none where the
 * message holds no image for its label, with the Mate whose store holds them.
 */
export type QuotedRequestPictures = QuotedPictures<Attached["images"][number] | null> & {
  readonly environmentId: Attached["environmentId"];
};

/** The quote's scale: a folded row's line, a card's title, a side panel's head. */
type QuotedRequestSize = "row" | "card" | "sheet";

const LINE: Record<QuotedRequestSize, string> = { row: "h-5", card: "h-6", sheet: "h-7" };
/** The words wrap as the title they stand for does; the pictures after them always show. */
const WORDS: Record<QuotedRequestSize, string> = {
  row: "truncate",
  card: "line-clamp-2",
  sheet: "line-clamp-3",
};

export function QuotedRequest({
  words,
  pictures,
  size,
}: {
  readonly words: string;
  readonly pictures: QuotedRequestPictures | undefined;
  readonly size: QuotedRequestSize;
}) {
  const images = useMemo(
    () => pictures?.shown.filter((picture) => picture !== null) ?? [],
    [pictures],
  );
  if (pictures === undefined) return words;
  return (
    <span className="inline-flex max-w-full min-w-0 items-start gap-2 align-top">
      {words === "" ? null : <span className={cn("min-w-0", WORDS[size])}>{words}</span>}
      <span className={cn("flex shrink-0 items-center gap-1", LINE[size])}>
        <AttachedThumbnails environmentId={pictures.environmentId} images={images}>
          {(thumbnails) =>
            pictures.shown.map((picture, index) => (
              <PictureMark
                key={picture?.id ?? `lost:${String(index)}`}
                row={size === "row"}
                thumbnail={
                  picture === null
                    ? { kind: "failed" }
                    : (thumbnails.get(picture.id) ?? { kind: "reading" })
                }
              />
            ))
          }
        </AttachedThumbnails>
        {pictures.more === 0 ? null : (
          <Text aria-hidden="true" variant="meta">{`+${String(pictures.more)}`}</Text>
        )}
        <span className="sr-only">
          {countWords(pictures.shown.length + pictures.more, "picture")}
        </span>
      </span>
    </span>
  );
}

/**
 * One picture, as tall as the line it stands on, at 3:2: the picture, its room held while it is
 * read, or a picture's mark where it cannot be shown.
 */
function PictureMark({ thumbnail, row }: { readonly thumbnail: Thumbnail; readonly row: boolean }) {
  return (
    <PictureFrame
      aria-hidden="true"
      className={row ? "h-5 w-7.5" : "h-6 w-9"}
      size="mark"
      waiting={thumbnail.kind === "reading"}
    >
      {thumbnail.kind === "read" ? (
        <AssetImage
          alt=""
          className="block size-full object-cover object-top"
          decoding="async"
          src={thumbnail.src}
        />
      ) : thumbnail.kind === "failed" ? (
        <span className="flex size-full items-center justify-center text-muted-foreground">
          <ImageIcon className="size-3.5" />
        </span>
      ) : null}
    </PictureFrame>
  );
}
