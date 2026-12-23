/**
 * What a person pointed at on a design's canvas, as the message carries it: above the composer's
 * words while it is written, on top of the sent message after. The reply's design card made small:
 * the top of its page on the canvas's ground, its name, the design's name quiet under it. Several
 * things of one page are that page once ("3 elements in Home"). A design with nothing drawn yet is
 * one quiet line; one that is gone, its name and the design's sign, never a broken frame.
 */
import { designFileKind } from "@t3tools/shared/design/format";
import type { DesignText } from "@t3tools/shared/design/model";
import { ShapesIcon, XIcon } from "lucide-react";
import { useMemo } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { PictureFrame } from "~/components/ui/picture-frame";
import { Text } from "~/components/ui/text";
import { cn } from "~/lib/utils";

import { assetUrlOf, designScreens } from "./designFiles";
import { usePointedDesign } from "./designData";
import { newDesignOf, pointedPlace } from "./designPointing";
import { ScreenPicture } from "./ScreenPicture";

type ThingSize = "row" | "message";

export function PointedThing(props: {
  readonly environmentId: Parameters<typeof usePointedDesign>[0];
  /** The context's label: what it points at, as the canvas says it ("Headline in Home"). */
  readonly label: string;
  /** The context's body, as its block carries it. */
  readonly body: string;
  /** `row` above the composer's words, `message` on top of a sent one. */
  readonly size: ThingSize;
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
      design={design === null || file === null ? null : { ...design, file }}
      size={props.size}
    />
  );
}

/** A pointed thing drawn: its page's top on the ground, or the quiet line of a new design. */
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
  readonly size: ThingSize;
  readonly onRemove?: (() => void) | undefined;
  readonly onOpen?: (() => void) | undefined;
}) {
  const { design, designName } = props;
  const page = useMemo(() => {
    const text = design?.files.get(design.file)?.text;
    return design === null || text === undefined
      ? null
      : {
          text,
          design: designScreens(design.files).page,
          assetUrl: assetUrlOf(design.assets),
        };
  }, [design]);
  const remove =
    props.onRemove === undefined ? null : (
      <Button
        aria-label={`Take ${props.label} off the message`}
        onClick={props.onRemove}
        size="icon-xs"
        variant="ghost"
      >
        <XIcon />
      </Button>
    );

  // A new design has nothing to show: one quiet line, no box.
  if (props.fresh && page === null) {
    return (
      <div className="flex items-center gap-1.5 text-muted-foreground" data-pointed-thing="new">
        <ShapesIcon aria-hidden="true" className="size-3.5 shrink-0" />
        <Text truncate variant="meta">{`New design: ${designName}`}</Text>
        {remove}
      </div>
    );
  }

  const words = (
    <span className="flex min-w-0 flex-col">
      <Text truncate variant="heading">
        {props.label}
      </Text>
      <Text truncate variant="meta">
        {designName}
      </Text>
    </span>
  );
  // The canvas's own ground, as the reply's design card stands its pages on, the page running off
  // its foot.
  const stage = (
    <Card
      className={
        props.size === "row"
          ? "h-12 w-18 flex-none overflow-hidden"
          : "h-30 w-48 flex-none overflow-hidden"
      }
      variant="well"
    >
      {page === null ? (
        <span className="grid flex-1 place-items-center text-muted-foreground">
          <ShapesIcon aria-hidden="true" className="size-4" />
        </span>
      ) : (
        <span
          className={
            props.size === "row"
              ? "flex min-h-0 flex-1 px-1.5 pt-1.5"
              : "flex min-h-0 flex-1 px-3 pt-3"
          }
        >
          <PictureFrame className="min-h-0 flex-1" edge="off-foot" size="control">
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
    </Card>
  );
  const body = (
    <span
      className={cn(
        "flex min-w-0 gap-2",
        props.size === "row" ? "items-center" : "flex-col items-start",
      )}
    >
      {stage}
      {words}
    </span>
  );
  return (
    <div
      className="flex min-w-0 items-start gap-1"
      data-pointed-thing={page === null ? "gone" : "page"}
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
      {remove}
    </div>
  );
}
