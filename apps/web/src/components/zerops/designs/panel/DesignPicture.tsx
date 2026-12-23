/**
 * A design by its screens: a line of sheets at one height, each at its own width down to its
 * device's fold, in the order the design holds them, a screen's phone page right after it. The
 * line is as tall as the room it is given and runs off that room's end where there are more: the
 * last sheet fades out there, so a design of twenty reads as a design of many, never as a crop.
 */
import { withCompanions } from "@t3tools/shared/design/format";
import type { DesignText } from "@t3tools/shared/design/model";
import { useMemo } from "react";

import { PictureFrame } from "~/components/ui/picture-frame";

import { sheetShapeOf } from "../app/turnDesigns.logic";
import { screenNameIn } from "../screenName";
import type { DesignLibrary } from "../source";
import { assetUrlOf, composeLibraryOf, designScreens } from "./designFiles";
import { ScreenPicture } from "./ScreenPicture";

/** The most sheets a line draws: more never fit a panel's width. */
const SHEETS_MOST = 8;

export function DesignPicture(props: {
  readonly files: ReadonlyMap<string, DesignText>;
  readonly assets: ReadonlyMap<string, { readonly url: string }>;
  readonly library?: DesignLibrary | null | undefined;
}) {
  const design = useMemo(() => designScreens(props.files), [props.files]);
  const library = useMemo(() => composeLibraryOf(props.library), [props.library]);
  const assetUrl = useMemo(() => assetUrlOf(props.assets), [props.assets]);
  const sheets = useMemo(
    () =>
      withCompanions(design.screens)
        .slice(0, SHEETS_MOST)
        .flatMap((file) => {
          const text = props.files.get(file)?.text;
          return text === undefined ? [] : [{ file, text, shape: sheetShapeOf(text, file) }];
        }),
    [design.screens, props.files],
  );
  if (sheets.length === 0) return null;
  return (
    <span className="flex h-full min-w-0 gap-3 overflow-hidden mask-r-from-90%">
      {sheets.map((sheet) => (
        <PictureFrame
          className="h-full flex-none"
          cut={sheet.shape.cut}
          key={sheet.file}
          render={<span />}
          size="control"
          style={{ aspectRatio: `${String(sheet.shape.width)} / ${String(sheet.shape.height)}` }}
        >
          <ScreenPicture
            assetUrl={assetUrl}
            className="size-full"
            design={design.page}
            fromTop
            library={library}
            text={sheet.text}
            title={screenNameIn(props.files, sheet.file)}
          />
        </PictureFrame>
      ))}
    </span>
  );
}
