import { displayChangeTitle } from "@t3tools/client-runtime/zerops";
import type { EnvironmentId, MessageAbout } from "@t3tools/contracts";
import type { ChangeLink } from "@t3tools/shared/hqChanges";
import { GitPullRequestIcon, XIcon } from "lucide-react";
import { useMemo, type RefObject } from "react";

import { useComposerDraftStore, type ComposerThreadTarget } from "~/composerDraftStore";
import { useNearViewport } from "~/hooks/useNearViewport";
import { useChangeFromFlow } from "~/zerops/useLinkedChange";
import {
  useHqPictureSource,
  useProjectedHqPicture,
  type HqPictureSource,
} from "~/zerops/useProjectedHqPicture";
import { useMateAppId } from "~/zerops/useTaskSession";
import type { ComposerPromptEditorHandle } from "../ComposerPromptEditor";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { PictureFrame } from "../ui/picture-frame";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { absoluteDescription } from "../zerops/review/ZeropsReview.logic";

/** The same work reference sits above the words while writing and after sending. */
export function MessageAboutChip({
  title,
  number,
  picture,
  onRemove,
}: {
  readonly title: string;
  readonly number: number;
  readonly picture?: string | undefined;
  readonly onRemove?: (() => void) | undefined;
}) {
  return (
    <Badge className="h-8 max-w-full overflow-visible" data-message-about>
      <PictureFrame size="control" className="grid h-6 w-8 shrink-0 place-items-center">
        {picture === undefined ? (
          <GitPullRequestIcon aria-hidden="true" className="size-3.5 text-muted-foreground" />
        ) : (
          <img alt="" src={picture} className="size-full object-cover" />
        )}
      </PictureFrame>
      <span className="shrink-0 text-muted-foreground">About</span>
      <Tooltip>
        <TooltipTrigger render={<span className="min-w-0 truncate font-medium" />}>
          {title}
        </TooltipTrigger>
        <TooltipPopup>{title}</TooltipPopup>
      </Tooltip>
      <span className="shrink-0 text-muted-foreground">#{number}</span>
      {onRemove === undefined ? null : (
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label="Remove work reference"
          onClick={onRemove}
        >
          <XIcon />
        </Button>
      )}
    </Badge>
  );
}

function firstChangePicture(
  description: string,
  link: ChangeLink,
  hqAddress: string | undefined,
  source: HqPictureSource,
) {
  const text = absoluteDescription(description, hqAddress);
  const images = text.matchAll(
    /!\[[^\]\n]*\]\(\s*<?([^\s)>]+)>?[^)\n]*\)|<img\b[^>]*?\ssrc\s*=\s*["']([^"']+)["'][^>]*>/giu,
  );
  for (const match of images) {
    const url = match[1] ?? match[2];
    if (url === undefined) continue;
    const picture = source.key(url)?.link;
    if (
      picture?.appId === link.appId &&
      picture.repo === link.repo &&
      picture.number === link.number
    ) {
      return url;
    }
  }
  return null;
}

export function ChatMessageAbout({
  about,
  environmentId,
  onRemove,
}: {
  readonly about: MessageAbout;
  readonly environmentId: EnvironmentId;
  readonly onRemove?: (() => void) | undefined;
}) {
  const appId = useMateAppId(environmentId);
  const link = useMemo(
    () => (appId === null ? null : { appId, repo: about.repo, number: about.number }),
    [about.repo, about.number, appId],
  );
  const { ref, near } = useNearViewport<HTMLDivElement>();
  const { hqAddress, pull } = useChangeFromFlow(link, near);
  const source = useHqPictureSource();
  const description = pull?.description;
  const pictureUrl = useMemo(
    () =>
      !near || description === undefined || link === null || source === undefined
        ? null
        : firstChangePicture(description, link, hqAddress, source),
    [description, link, hqAddress, near, source],
  );
  const picture = useProjectedHqPicture(source, pictureUrl);
  return (
    <div ref={ref} className="mb-2 min-w-0">
      <MessageAboutChip
        title={pull === undefined ? about.repo : displayChangeTitle(pull)}
        number={about.number}
        picture={picture.kind === "read" ? picture.src : undefined}
        onRemove={onRemove}
      />
    </div>
  );
}

export function ComposerDraftAbout({
  about,
  target,
  environmentId,
  editorRef,
}: {
  readonly about: MessageAbout | undefined;
  readonly target: ComposerThreadTarget;
  readonly environmentId: EnvironmentId;
  readonly editorRef: RefObject<ComposerPromptEditorHandle | null>;
}) {
  if (about === undefined) return null;
  return (
    <ChatMessageAbout
      about={about}
      environmentId={environmentId}
      onRemove={() => {
        useComposerDraftStore.getState().setAbout(target, undefined);
        editorRef.current?.focusAtEnd();
      }}
    />
  );
}
