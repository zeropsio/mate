/**
 * A design, a screen or a component as the composer's `@` row shows it: a small picture of it at
 * the row's line, or the design's sign while there is nothing to draw yet.
 */
import { ShapesIcon } from "lucide-react";

import { PictureFrame } from "~/components/ui/picture-frame";

import type { DesignMention } from "./designMentions";
import { ScreenPicture } from "./ScreenPicture";

const noAsset = () => null;

/** A row's picture: as tall as its line, a screen's shape. */
const PICTURE = { width: 36, height: 22 } as const;

export function DesignMentionPicture({ mention }: { readonly mention: DesignMention }) {
  if (mention.picture === null) {
    return <ShapesIcon aria-hidden="true" className="size-4 shrink-0 text-secondary-label" />;
  }
  return (
    <span className="flex shrink-0">
      <PictureFrame size="mark" style={PICTURE}>
        <ScreenPicture
          assetUrl={noAsset}
          className="size-full"
          parts={mention.picture.parts}
          text={mention.picture.text}
          theme={mention.picture.theme}
          title={mention.name}
        />
      </PictureFrame>
    </span>
  );
}
