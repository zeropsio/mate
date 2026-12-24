/**
 * What a person pointed at on a design's canvas, as the message carries it: one line above the
 * composer's words while it is written, the same line on top of the sent message after. Its page
 * as a small sheet in its own shape, as a reply stands its pages, then what is pointed at in the
 * canvas's words and the design's name, quiet. Several things of one page are that page once
 * ("3 things in Home"). A design with nothing drawn yet, and one that is gone, have no sheet: the
 * design's sign stands in its place.
 */
import { designFileKind } from "@t3tools/shared/design/format";
import type { DesignText } from "@t3tools/shared/design/model";
import { XIcon } from "lucide-react";
import { useMemo } from "react";

import { DesignIcon } from "~/components/Icons";
import { Button } from "~/components/ui/button";
import { PictureFrame } from "~/components/ui/picture-frame";
import { Text } from "~/components/ui/text";

import { assetUrlOf, designScreens } from "./designFiles";
import { usePointedDesign } from "./designData";
import { newDesignOf, pointedPlace } from "./designPointing";
import { ScreenPicture } from "./ScreenPicture";
import { sheetShapeOf, sheetsGuessed } from "../app/turnDesigns.logic";

/** The small sheet's height: a line of the label's with air. */
const SHEET_HEIGHT = 28;

export function PointedThing(props: {
  readonly environmentId: Parameters<typeof usePointedDesign>[0];
  /** The context's label: what it points at, as the canvas says it ("Headline in Home"). */
  readonly label: string;
  /** The context's body, as its block carries it. */
  readonly body: string;
  readonly onRemove?: (() => void) | undefined;
  readonly onOpen?: (() => void) | undefined;
}) {
  const place = pointedPlace({ kind: "design", header: props.label, body: props.body });
  const fresh = newDesignOf(props.body);
  const design = usePointedDesign(props.environmentId, place?.design ?? null);
  const file =
    place?.file !== null && place?.file !== undefined && designFileKind(place.file) === "screen"
      ? place.file
      : null;
  const designName = design?.name ?? fresh?.name ?? place?.design.split("/").at(-1) ?? "A design";
  return (
    <PointedThingView
      designName={designName}
      fresh={fresh !== null}
      label={props.label}
      onOpen={props.onOpen}
      onRemove={props.onRemove}
      design={design == null || file === null ? null : { ...design, file }}
      waitingFor={design === undefined && fresh === null ? file : null}
    />
  );
}

/** A pointed thing drawn: its page's small sheet, or the design's sign, and its words. */
export function PointedThingView(props: {
  readonly label: string;
  readonly designName: string;
  /** Its design's files and the page it stands on; null where it is not there to draw. */
  readonly design: {
    readonly files: ReadonlyMap<string, DesignText>;
    readonly assets: ReadonlyMap<string, { readonly url: string }>;
    readonly file: string;
  } | null;
  /** A new design with nothing drawn yet. */
  readonly fresh: boolean;
  /**
   * The page it stands on while its design is read: its sheet holds the room it will take, by the
   * page's name (`sheetsGuessed`), so the message never grows when it comes.
   */
  readonly waitingFor?: string | null | undefined;
  readonly onRemove?: (() => void) | undefined;
  readonly onOpen?: (() => void) | undefined;
}) {
  const { design, designName } = props;
  const page = useMemo(() => {
    const text = design?.files.get(design.file)?.text;
    if (design === null || text === undefined) return null;
    const shape = sheetShapeOf(text, design.file);
    return {
      text,
      design: designScreens(design.files).page,
      assetUrl: assetUrlOf(design.assets),
      width: Math.round((SHEET_HEIGHT * shape.width) / shape.height),
    };
  }, [design]);
  const waiting = useMemo(() => {
    const file = props.waitingFor;
    const shape = page === null && file != null ? sheetsGuessed([file])[0] : undefined;
    return shape === undefined ? null : Math.round((SHEET_HEIGHT * shape.width) / shape.height);
  }, [page, props.waitingFor]);
  // A whole design pointed at is named once: its name is the label.
  const label = props.fresh && props.label === designName ? "New design" : props.label;
  const body = (
    <span className="flex min-w-0 items-center gap-2">
      {waiting !== null ? (
        <span className="flex flex-none" style={{ width: waiting, height: SHEET_HEIGHT }}>
          <PictureFrame className="size-full" size="mark" />
        </span>
      ) : page === null ? (
        <DesignIcon aria-hidden="true" className="size-4 flex-none text-muted-foreground" />
      ) : (
        <span className="flex flex-none" style={{ width: page.width, height: SHEET_HEIGHT }}>
          <PictureFrame className="size-full" size="mark">
            <ScreenPicture
              assetUrl={page.assetUrl}
              className="size-full"
              design={page.design}
              fromTop
              text={page.text}
              title={props.label}
            />
          </PictureFrame>
        </span>
      )}
      {/* Both give way to the line's edge, the design's name first: the × never stands on them. */}
      <Text className="min-w-12" truncate variant="heading">
        {label}
      </Text>
      {props.label === designName && !props.fresh ? null : (
        <Text className="min-w-0 shrink-1000" truncate variant="meta">
          {designName}
        </Text>
      )}
    </span>
  );
  return (
    <div
      className="flex min-w-0 items-center gap-1"
      data-pointed-thing={page !== null ? "page" : props.fresh ? "new" : "gone"}
    >
      {props.onOpen === undefined ? (
        body
      ) : (
        <Button
          aria-label={`${props.label}: show it on the canvas`}
          className="min-w-0 text-start"
          onClick={props.onOpen}
          variant="bare"
        >
          {body}
        </Button>
      )}
      {props.onRemove === undefined ? null : (
        <Button
          aria-label={`Take ${props.label} off the message`}
          onClick={props.onRemove}
          size="icon-xs"
          variant="ghost"
        >
          <XIcon />
        </Button>
      )}
    </div>
  );
}
