import { use, useMemo } from "react";
import { AssetImage } from "~/assets/AssetImage";
import { useAssetUrls } from "../../assets/assetUrls";
import { selectMessageImageResources } from "../../session-logic";
import type { ChatImageAttachment, ChatAttachment } from "../../types";
import { MessageFilesAbove, useMessageFileUrls } from "./MessageFiles";
import { TimelineRowCtx } from "./timelineContext";
import { PictureFrame } from "~/components/ui/picture-frame";
import { Button } from "~/components/ui/button";
import { Loading } from "~/components/ui/loading";
import { MessageBubble } from "~/components/ui/message-bubble";
import { Skeleton } from "~/components/ui/skeleton";

/**
 * The person's answer to the Mate's question, where it reached the Mate: on their side, in their
 * bubble, whole — it stands nowhere else. A message they sent into the run stands on the page
 * above the card, and its line in the card only marks where it was read (`itemLine`).
 */
export function PersonMark({ words }: { readonly words: string }) {
  return (
    <MessageBubble className="max-w-4/5" data-chat-kind="person">
      <p className="whitespace-pre-wrap break-words">{words}</p>
    </MessageBubble>
  );
}

/** Files recorded with a question response, beside the answer's own words. */
export function AnswerFiles({
  attachments,
}: {
  readonly attachments: ReadonlyArray<ChatAttachment>;
}) {
  const { activeThreadEnvironmentId } = use(TimelineRowCtx);
  const pictures = attachments.filter(
    (attachment): attachment is ChatImageAttachment => attachment.type === "image",
  );
  const files = attachments.filter((attachment) => attachment.type !== "image");
  const urls = useMessageFileUrls(activeThreadEnvironmentId, files);
  return (
    <div className="grid gap-2">
      <PersonPictures pictures={pictures} />
      <MessageFilesAbove files={files} urls={urls} />
    </div>
  );
}

/** The pictures of an answer: a compact strip, each opening the viewer on all of them. */
function PersonPictures({ pictures }: { readonly pictures: ReadonlyArray<ChatImageAttachment> }) {
  const { activeThreadEnvironmentId, onImageExpand } = use(TimelineRowCtx);
  const resources = useMemo(() => selectMessageImageResources(pictures), [pictures]);
  const urls = useAssetUrls(activeThreadEnvironmentId, resources);
  const byId = new Map(
    resources.flatMap((resource, index) => {
      const url = urls[index];
      return resource._tag === "attachment" && url ? [[resource.attachmentId, url] as const] : [];
    }),
  );
  const shown = pictures.map((picture) => ({
    picture,
    src: byId.get(picture.id) ?? picture.previewUrl ?? null,
  }));
  const viewable = shown.flatMap(({ picture, src }) =>
    src === null ? [] : [{ src, name: picture.name }],
  );
  return (
    <span className="flex min-w-0 flex-wrap gap-1.5" data-person-pictures>
      {shown.map(({ picture, src }) =>
        src === null ? (
          <Loading key={picture.id} label={picture.name}>
            <Skeleton className="h-16 w-24" surface="card" />
          </Loading>
        ) : (
          <Button
            key={picture.id}
            aria-label={`Open ${picture.name}`}
            className="block h-16 w-32 cursor-zoom-in"
            onClick={() =>
              onImageExpand({
                images: viewable,
                index: Math.max(
                  0,
                  viewable.findIndex((view) => view.src === src),
                ),
              })
            }
            variant="bare"
          >
            <PictureFrame className="size-full" size="control">
              <AssetImage
                loading="lazy"
                decoding="async"
                alt={picture.name}
                className="block size-full object-cover object-top"
                src={src}
              />
            </PictureFrame>
          </Button>
        ),
      )}
    </span>
  );
}
