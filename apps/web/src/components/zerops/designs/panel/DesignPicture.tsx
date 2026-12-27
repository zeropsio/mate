/**
 * A design by its pages: a line of sheets at one height, each at its own width down to its
 * device's fold, in the order the design holds them, a page's phone page right after it. The
 * line is as tall as the room it is given and runs off that room's end where there are more: the
 * last sheet fades out there, so a design of twenty reads as a design of many, never as a crop.
 * A shape lying loose on the canvas is no page: it is neither counted nor drawn. Before its files
 * are read the line stands as many sheets as the design has pages, waiting in a page's shape.
 */
import { deviceHeight, withCompanions } from "@t3tools/shared/design/format";
import type { DesignText } from "@t3tools/shared/design/model";
import { looseThingOf } from "@t3tools/shared/design/loose";
import { DEFAULT_SCREEN_WIDTH, readScreen } from "@t3tools/shared/design/tree";
import { MOTION } from "@t3tools/shared/brand";
import { useMemo, useState } from "react";

import { PictureFrame } from "~/components/ui/picture-frame";
import { prefersReducedMotion } from "~/lib/reducedMotion";

import { sheetShapeOf } from "../app/turnDesigns.logic";
import { screenNameIn } from "../screenName";
import type { DesignLibrary, DesignSource } from "../source";
import { groundOf, pageTheme } from "../stage/ground";
import { useCardPicture, type CardDesign } from "./cardPictures";
import { designScreens } from "./designFiles";
import { useDesignTailwind } from "./designTailwind";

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
}

/** A design's pages as its card counts and draws them: never a shape lying loose. */
export function cardSheetsOf(files: ReadonlyMap<string, DesignText>): CardSheets {
  const design = designScreens(files);
  const theme = files.get("theme.css")?.text ?? null;
  const pages = design.screens.filter((file) => {
    const text = files.get(file)?.text;
    return text !== undefined && looseThingOf(readScreen(text), theme) === null;
  });
  return {
    pages: pages.length,
    sheets: withCompanions(pages)
      .slice(0, SHEETS_MOST)
      .flatMap((file) => {
        const text = files.get(file)?.text;
        return text === undefined ? [] : [{ file, text, shape: sheetShapeOf(text, file) }];
      }),
  };
}

export function DesignPicture(props: {
  /** Its sheets once its files are read; null while they are on their way. */
  readonly sheets: CardSheets | null;
  /** How many sheets stand waiting while its files are on their way. */
  readonly waiting: number;
  readonly files: ReadonlyMap<string, DesignText>;
  readonly assets: DesignSource["assets"];
  readonly library?: DesignLibrary | null | undefined;
  /** The design's folder: its pages' pictures are forgotten with it. */
  readonly path: string;
}) {
  const { sheets, files, assets, library, path } = props;
  const design = useMemo(
    () => ({ files, assets, library: library ?? null }),
    [assets, files, library],
  );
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
            {sheet === undefined ? null : (
              <SheetPicture
                cut={shape.cut}
                design={design}
                path={path}
                text={sheet.text}
                title={screenNameIn(files, sheet.file)}
                width={shape.width}
              />
            )}
          </PictureFrame>
        );
      })}
    </span>
  );
}

/**
 * One sheet's page as its picture (`useCardPicture`): the width filled from its top, a page longer
 * than its sheet fading at its foot into its own ground. A changed page's picture fades in over the
 * one before, which stands until then: never an old picture without the new one coming.
 */
function SheetPicture(props: {
  readonly text: string;
  readonly width: number;
  readonly cut: boolean;
  readonly design: CardDesign;
  readonly path: string;
  readonly title: string;
}) {
  const { text, width, design, path } = props;
  const tailwind = useDesignTailwind();
  const page = useMemo(
    () => ({ text, pageWidth: width, design, path }),
    [design, path, text, width],
  );
  const { url } = useCardPicture(page, tailwind);
  // The picture standing, and the one coming over it until it has faded in.
  const [standing, setStanding] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<string | null>(null);
  const coming = url !== null && url !== standing ? url : null;
  const ground = useMemo(
    () =>
      props.cut
        ? groundOf(
            { tree: readScreen(text), text },
            pageTheme(design.files.get("theme.css")?.text ?? null),
            null,
          )
        : null,
    [design.files, props.cut, text],
  );
  const still = prefersReducedMotion();
  return (
    <span aria-label={props.title} className="relative block size-full overflow-hidden" role="img">
      {standing === null ? null : (
        <img alt="" className="absolute inset-x-0 top-0 w-full" draggable={false} src={standing} />
      )}
      {coming === null ? null : (
        <img
          alt=""
          className="absolute inset-x-0 top-0 w-full"
          draggable={false}
          onLoad={() => {
            if (still) setStanding(coming);
            else setLoaded(coming);
          }}
          onTransitionEnd={() => setStanding(coming)}
          src={coming}
          style={{
            opacity: loaded === coming ? 1 : 0,
            transition: still
              ? undefined
              : `opacity ${String(MOTION.duration.base)}ms ${MOTION.easing.out}`,
          }}
        />
      )}
      {ground === null ? null : (
        <span
          className="absolute inset-x-0 bottom-0"
          style={{ height: "9%", background: `linear-gradient(to bottom, transparent, ${ground})` }}
        />
      )}
    </span>
  );
}
