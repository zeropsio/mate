/**
 * A design by its pages: a line of sheets at one height, each at its own width down to its
 * device's fold, in the order the design holds them, a page's phone page right after it. The
 * line is as tall as the room it is given and runs off that room's end where there are more: the
 * last sheet fades out there, so a design of twenty reads as a design of many, never as a crop.
 * A shape lying loose on the canvas is no page: it is neither counted nor drawn. Before its files
 * are read the line stands as many sheets as the design has pages, waiting in a page's shape.
 */
import { deviceHeight, withCompanions } from "@t3tools/shared/design/format";
import type { DesignPageFiles } from "@t3tools/shared/design/compose";
import type { DesignText } from "@t3tools/shared/design/model";
import { DEFAULT_SCREEN_WIDTH, isLooseShape, readScreen } from "@t3tools/shared/design/tree";
import { useMemo } from "react";

import { PictureFrame } from "~/components/ui/picture-frame";

import { sheetShapeOf } from "../app/turnDesigns.logic";
import { screenNameIn } from "../screenName";
import type { DesignLibrary } from "../source";
import { assetUrlOf, composeLibraryOf, designScreens } from "./designFiles";
import { ScreenPicture } from "./ScreenPicture";

/** The most sheets a line draws: more never fit a panel's width. */
export const SHEETS_MOST = 8;

/** A page whose size is not known yet stands as a desktop page to its fold. */
const UNKNOWN_SHAPE = {
  width: DEFAULT_SCREEN_WIDTH,
  height: deviceHeight(DEFAULT_SCREEN_WIDTH),
  cut: false,
} as const;

/** What a design's card shows of it: how many pages it has, and the sheets its line draws. */
export interface CardSheets {
  readonly pages: number;
  readonly sheets: ReadonlyArray<{
    readonly file: string;
    readonly text: string;
    readonly shape: { readonly width: number; readonly height: number; readonly cut: boolean };
  }>;
  readonly page: DesignPageFiles;
}

/** A design's pages as its card counts and draws them: never a shape lying loose. */
export function cardSheetsOf(files: ReadonlyMap<string, DesignText>): CardSheets {
  const design = designScreens(files);
  const pages = design.screens.filter((file) => {
    const text = files.get(file)?.text;
    return text !== undefined && !isLooseShape(readScreen(text));
  });
  return {
    pages: pages.length,
    sheets: withCompanions(pages)
      .slice(0, SHEETS_MOST)
      .flatMap((file) => {
        const text = files.get(file)?.text;
        return text === undefined ? [] : [{ file, text, shape: sheetShapeOf(text, file) }];
      }),
    page: design.page,
  };
}

export function DesignPicture(props: {
  /** Its sheets once its files are read; null while they are on their way. */
  readonly sheets: CardSheets | null;
  /** How many sheets stand waiting while its files are on their way. */
  readonly waiting: number;
  readonly files: ReadonlyMap<string, DesignText>;
  readonly assets: ReadonlyMap<string, { readonly url: string }>;
  readonly library?: DesignLibrary | null | undefined;
}) {
  const library = useMemo(() => composeLibraryOf(props.library), [props.library]);
  const assetUrl = useMemo(() => assetUrlOf(props.assets), [props.assets]);
  const { sheets } = props;
  const count = sheets === null ? Math.min(props.waiting, SHEETS_MOST) : sheets.sheets.length;
  if (count === 0) return null;
  return (
    <span className="flex h-full min-w-0 gap-3 overflow-hidden mask-r-from-90%">
      {Array.from({ length: count }, (_, index) => {
        const sheet = sheets?.sheets[index];
        const shape = sheet?.shape ?? UNKNOWN_SHAPE;
        // Keyed by place: a sheet that waited is the one its page then fades into.
        return (
          <PictureFrame
            className="h-full flex-none"
            cut={shape.cut}
            key={index}
            render={<span />}
            size="control"
            style={{ aspectRatio: `${String(shape.width)} / ${String(shape.height)}` }}
            waiting={sheet === undefined}
          >
            {sheet === undefined || sheets === null ? null : (
              <ScreenPicture
                assetUrl={assetUrl}
                className="size-full"
                design={sheets.page}
                fromTop
                library={library}
                text={sheet.text}
                title={screenNameIn(props.files, sheet.file)}
              />
            )}
          </PictureFrame>
        );
      })}
    </span>
  );
}
