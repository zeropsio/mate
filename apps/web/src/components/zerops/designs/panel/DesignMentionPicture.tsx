/**
 * A design, a screen or a component as the composer's `@` row shows it: a small picture of it at
 * the row's line, or the design's sign while there is nothing to draw yet.
 */

import { DesignIcon } from "~/components/Icons";
import { PictureFrame } from "~/components/ui/picture-frame";

import type { DesignMention } from "./designMentions";
import { ScreenPicture } from "./ScreenPicture";

/** A row's picture: as tall as its line, a screen's shape. */
const PICTURE = { width: 36, height: 22 } as const;

export function DesignMentionPicture({ mention }: { readonly mention: DesignMention }) {
  if (mention.picture === null) {
    return <DesignIcon aria-hidden="true" className="size-4 shrink-0 text-secondary-label" />;
  }
  return (
    <span className="flex shrink-0">
      <PictureFrame size="mark" style={PICTURE}>
        <ScreenPicture
          assetUrl={mention.picture.assetUrl}
          className="size-full"
          design={mention.picture.design}
          text={mention.picture.text}
          title={mention.name}
        />
      </PictureFrame>
    </span>
  );
}
